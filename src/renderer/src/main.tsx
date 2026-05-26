import './assets/main.css'

// Apply saved theme before first paint to avoid flash
document.documentElement.setAttribute('data-theme', localStorage.getItem('theme') ?? 'linear-light')

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
