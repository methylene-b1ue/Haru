import { host } from './host'

/**
 * 폰의 자세로 몸의 자세를 짐작한다.
 * 위쪽 방향을 기기 좌표로 바꾸면, 누워서 보는 폰은 화면이 아래(z<0)나 옆(|x|↑)을 향하고
 * 앉아서 보는 폰은 위(z>0, y>0)를 향한다.
 */
type Ask = { requestPermission?: () => Promise<string> }
export interface Up { x: number; y: number; z: number }

/** 몸으로 할 수 있는 기기인가 */
export const canTilt = () => host.sensors && typeof DeviceOrientationEvent !== 'undefined' && 'ontouchstart' in window
export async function allowMotion(): Promise<boolean> {
  try {
    if (typeof DeviceOrientationEvent === 'undefined') return false
    const D = DeviceOrientationEvent as unknown as Ask
    if (D.requestPermission) return (await D.requestPermission()) === 'granted'
    return true
  } catch { return false }
}
export function upVector(beta: number, gamma: number): Up {
  const b = (beta * Math.PI) / 180, g = (gamma * Math.PI) / 180
  return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) }
}
export function watchTilt(f: (u: Up) => void): () => void {
  const on = (e: DeviceOrientationEvent) => { if (e.beta !== null && e.gamma !== null) f(upVector(e.beta, e.gamma)) }
  addEventListener('deviceorientation', on)
  return () => removeEventListener('deviceorientation', on)
}
/** 앉은 정도(대략 -1.2 누움 … 1 앉음) */
export const uprightness = (u: Up) => u.z * 0.7 + u.y * 0.6 - Math.abs(u.x) * 0.55
export const faceDown = (u: Up) => u.z < -0.93
