import { Component, type ReactNode } from 'react'
import { SAVE_KEY } from '../engine'

/** If something breaks, show a way out instead of a blank page. */
export class Oops extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <main className="title-screen">
        <h1 className="logo">Oops</h1>
        <p className="tagline">Something broke. Even the best teams have incidents.</p>
        <p className="blurb">{this.state.error.message}</p>
        <button
          className="btn btn-big"
          onClick={() => {
            localStorage.removeItem(SAVE_KEY)
            location.reload()
          }}
        >
          Start over
        </button>
      </main>
    )
  }
}
