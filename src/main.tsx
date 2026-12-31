import { createRoot } from 'react-dom/client'
import { App } from './App'
import { flush, load } from './engine/store'
import { Net } from './ui/Net'
import { probe } from './ui/push'
import './app.css'

void load().then(probe)
createRoot(document.getElementById('root')!).render(<Net><App /></Net>)
addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => { if (document.hidden) flush() })
if (navigator.storage?.persist && self === top) void navigator.storage.persist().catch(() => false)
if (import.meta.env.PROD && 'serviceWorker' in navigator && self === top && /^https?:$/.test(location.protocol)) void navigator.serviceWorker.register('./sw.js').catch(() => {})
