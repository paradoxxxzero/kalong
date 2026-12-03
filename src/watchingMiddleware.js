import { SET_FRAMES, refreshPrompt } from './actions'

export default function watchingMiddleware(store) {
  return next => action => {
    const rv = next(action)
    if (action.type === SET_FRAMES) {
      const { scrollback, activeFrame } = store.getState()
      scrollback.forEach(
        ({ key, source, prompt, command, frame, watching, noRefresh }) => {
          if (noRefresh) {
            return
          }
          // Restored pins have no frame: they follow the active one
          const target = frame || activeFrame
          if (
            watching?.includes('all') ||
            (watching?.includes('frame') && activeFrame === target)
          ) {
            store.dispatch(
              refreshPrompt(
                key,
                source ?? prompt.replace(/…$/, ''),
                command,
                target
              )
            )
          }
        }
      )
    }
    return rv
  }
}
