import { createRoot } from 'react-dom/client'
import { App } from './App'
import { catchUp, flush } from './engine/store'
import { Net } from './ui/Net'
import { start } from './ui/host'
import { probe } from './ui/push'
import './app.css'

void start().then(probe)
createRoot(document.getElementById('root')!).render(<Net><App /></Net>)
addEventListener('pagehide', flush)
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else catchUp() })
addEventListener('storage', (e) => { if (e.key === 'haru' && document.hidden) catchUp() })
if (navigator.storage?.persist && self === top) void navigator.storage.persist().catch(() => false)
if (import.meta.env.PROD && !__SINGLE__ && 'serviceWorker' in navigator && self === top && /^https?:$/.test(location.protocol)) void navigator.serviceWorker.register('./sw.js').catch(() => {})
