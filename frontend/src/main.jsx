import { StrictMode, Component } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import Account from './Account.jsx'

document.documentElement.classList.toggle('dark', localStorage.getItem('tredit-theme') === 'dark')

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', fontFamily: 'monospace', color: 'red' }}>
          <h2>Your diary could not open.</h2>
          <button onClick={() => window.location.reload()}>Reload diary</button>
        </div>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <Account>
        <App />
      </Account>
    </ErrorBoundary>
  </StrictMode>,
)
