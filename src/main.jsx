// Before anything: an invitation's "?ref=CODE" is kept in the REAL storage, so
// it survives a guest visit and is there at sign-up (lib/referralLink.js).
import './lib/referralLink'
// Then: in a guest session this swaps localStorage for an in-memory copy,
// before any other module can read or write it (see firebase/guest.js).
import './firebase/guest'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { registerServiceWorker } from './lib/pwa'

// Installable app + offline shell (production builds only, see lib/pwa.js).
registerServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
