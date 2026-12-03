import React from 'react'
import { createRoot } from 'react-dom/client'
import { Provider } from 'react-redux'

import ErrorBoundary from './ErrorBoundary'
import { serializePinned } from './persistence'
import { store } from './store'
import ThemedApp from './ThemedApp'

const storageSet = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (error) {
    console.warn(`Failed to save ${key} to localStorage:`, error)
  }
}
// Only write what changed: this runs on every dispatched action
let previous = {}
store.subscribe(() => {
  const state = store.getState()
  if (state.history !== previous.history) {
    storageSet('history', state.history)
  }
  if (state.spacing !== previous.spacing) {
    storageSet('spacing', state.spacing)
  }
  if (state.invert !== previous.invert) {
    storageSet('invert', state.invert)
  }
  if (state.scrollback !== previous.scrollback) {
    storageSet('scrollback', serializePinned(state.scrollback))
  }
  previous = state
})

if (
  // eslint-disable-next-line no-undef
  process.env.NODE_ENV === 'production' ||
  !document.getElementById('root').innerHTML
) {
  createRoot(document.getElementById('root')).render(
    <ErrorBoundary root>
      <Provider store={store}>
        <ThemedApp />
      </Provider>
    </ErrorBoundary>
  )
}
