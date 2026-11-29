import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './app/App'
import './display/displayScale.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('The application root is missing.')
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const scope = import.meta.env.BASE_URL
  void navigator.serviceWorker.register(scope + 'sw.js', { scope, updateViaCache: 'none' })
    .catch(error => console.warn('Motion offline access could not be installed.', error))
}
