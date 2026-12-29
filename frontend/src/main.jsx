import { StrictMode, Component } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import UpdateNotice from './components/layout/UpdateNotice'
import About from './pages/About/About.jsx'
import DiaryApp from './DiaryApp.jsx'
import { prepareOfflineShell } from './offlineShell.js'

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
        <main className="page-shell space-y-4" role="alert">
          <h1>We couldn't open your diary</h1>
          <p className="text-on-surface-variant">Your saved records are kept on this device. Reload to try again.</p>
          <button className="action action-primary" onClick={() => window.location.reload()}>Reload Tredit</button>
        </main>
      )
    }
    return this.props.children
  }
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <UpdateNotice/>
    <ErrorBoundary>
      {/^\/about\/?$/.test(location.pathname)
        ? <About />
        : <DiaryApp />}
    </ErrorBoundary>
  </StrictMode>,
)
if (navigator.onLine) void prepareOfflineShell()
