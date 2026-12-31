interface Prompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }
let ev: Prompt | null = null
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ev = e as Prompt })
export const canInstall = () => !!ev
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) && self === top
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || !!(navigator as { standalone?: boolean }).standalone
export async function install() { if (!ev) return; await ev.prompt(); await ev.userChoice; ev = null }
