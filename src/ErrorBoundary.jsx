import React from 'react'

// Deliberately free of MUI and the store: it must render when they are what
// crashed.
export default class ErrorBoundary extends React.Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Kalong rendering error:', error, info?.componentStack)
  }

  handleRetry = () => this.setState({ error: null })

  handleReset = () => {
    try {
      localStorage.clear()
    } catch (error) {
      console.warn('Failed to clear localStorage:', error)
    }
    window.location.reload()
  }

  render() {
    const { error } = this.state
    if (!error) {
      return this.props.children
    }
    const style = { font: '14px monospace', color: '#c62828', padding: 8 }
    return (
      <div style={style} role="alert">
        <div>
          {this.props.root ? 'Kalong crashed' : 'Could not display this'}:{' '}
          {String(error?.message || error)}
        </div>
        <button onClick={this.handleRetry}>Retry</button>
        {this.props.root && (
          <button onClick={this.handleReset}>
            Clear saved state and reload
          </button>
        )}
      </div>
    )
  }
}
