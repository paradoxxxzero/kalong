import { setConnectionState } from './actions'

export default function websocketMiddleware(store) {
  let closing = false
  // The config only arrives with SET_INFO, long after the middleware creation
  const isVerbose = () =>
    ['debug', 'info'].includes(store.getState().config?.log)
  const queue = []

  const createSocket = () => {
    const url = new URL(window.location.href)
    url.protocol = url.protocol === 'http:' ? 'ws:' : 'wss:'
    if (window.KALONG_WS_HOST || import.meta.env.KALONG_WS_HOST) {
      url.hostname = window.KALONG_WS_HOST || import.meta.env.KALONG_WS_HOST
    }
    if (window.KALONG_WS_PORT || import.meta.env.KALONG_WS_PORT) {
      url.port = window.KALONG_WS_PORT || import.meta.env.KALONG_WS_PORT
    }
    return new WebSocket(url)
  }

  // Every socket, including reconnections, needs its handlers
  const connect = () => {
    const socket = createSocket()
    window.ws = socket

    socket.onopen = () => {
      store.dispatch(setConnectionState('open'))
      while (queue.length) {
        socket.send(queue.shift())
      }
    }

    socket.onmessage = ({ data }) => {
      let action
      try {
        action = JSON.parse(data)
      } catch (error) {
        console.error('Invalid message from server:', error, data)
        return
      }
      if (isVerbose()) {
        const { type, ...rest } = action
        console.log('->', type, rest)
      }
      store.dispatch(action)
    }

    socket.onclose = () => {
      store.dispatch(setConnectionState('closed'))
      setTimeout(() => closing || window.close(), 10)
    }
    return socket
  }

  let ws = connect()

  window.addEventListener('beforeunload', function (e) {
    delete e.returnValue
    if (ws.readyState === WebSocket.OPEN) {
      try {
        closing = true
        ws.close()
      } catch (e) {
        console.error(e)
      }
    }
  })

  return next => action => {
    if (action.remote) {
      const packet = JSON.stringify(action)
      if (ws.readyState === WebSocket.OPEN) {
        if (isVerbose()) {
          const { type, ...data } = action
          console.log('<-', type, data)
        }
        ws.send(packet)
      } else {
        if (isVerbose()) {
          const { type, ...data } = action
          console.log('><', type, data)
        }
        queue.push(packet)
        if (ws.readyState === WebSocket.CLOSED) {
          store.dispatch(setConnectionState('connecting'))
          ws = connect()
        }
      }
    }
    return next(action)
  }
}
