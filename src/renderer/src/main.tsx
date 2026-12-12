import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles/tokens.css'
import './styles/global.css'
import './styles/shell.css'
import './styles/canvas.css'
import './styles/welcome.css'

const host = document.getElementById('root')
if (!host) throw new Error('Root element #root is missing from index.html')

createRoot(host).render(
  <StrictMode>
    <App />
  </StrictMode>
)
