import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import WarningPage from './WarningPage'
import './warning.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WarningPage />
  </StrictMode>,
)
