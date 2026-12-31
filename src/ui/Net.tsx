import { Component, type ReactNode } from 'react'
import { dropActive, flush } from '../engine/store'

/** 화면이 깨져도 빈 화면으로 두지 않는다. 기록은 화면과 따로 저장되어 있다. */
export class Net extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  componentDidCatch(e: unknown) { console.error(e) }
  render() {
    if (!this.state.bad) return this.props.children
    return (
      <main className="page"><div className="page-body oops">
        <h1>화면이 잠깐 엉켰어요</h1><p>잘못 누른 게 아니에요. 기록은 그대로 있어요.</p>
        <button className="btn" onClick={() => { try { dropActive(); flush() } catch { /* 그대로 다시 연다 */ } location.reload() }}>다시 열기</button>
      </div></main>
    )
  }
}
