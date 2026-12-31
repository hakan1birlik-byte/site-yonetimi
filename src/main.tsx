import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import './index.css'
import App from './App'
import { OturumSaglayici } from './lib/oturum'
import { BildirimSaglayici } from './ui/temel'
import { temaUygula } from './lib/tema'

temaUygula()
createRoot(document.getElementById('root')!).render(<StrictMode><HashRouter><OturumSaglayici><BildirimSaglayici><App /></BildirimSaglayici></OturumSaglayici></HashRouter></StrictMode>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {})
