import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import HostedDemo from './HostedDemo.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {import.meta.env.VITE_HOSTED_DEMO === 'true' ? <HostedDemo /> : <App />}
  </StrictMode>,
)
