import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import { observeVisits } from './app/telemetry'
import './display/displayScale.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('The application root is missing.')
}

function Motion() {
  useEffect(observeVisits, [])
  useEffect(() => {
    const started = setTimeout(() => window.dispatchEvent(new Event('motion:started')), 0)
    return () => clearTimeout(started)
  }, [])
  return <App />
}

createRoot(root).render(
  <StrictMode>
    <Motion />
  </StrictMode>,
)
