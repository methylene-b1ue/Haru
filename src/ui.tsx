import { useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import type { Sky } from '../shared/types.ts';
import { get, set, subscribe } from './store.ts';
import { useSyncExternalStore } from 'react';

const P: Record<string, ReactNode> = {
  now: <><path d="M3 18h18M6 14.5a6 6 0 0 1 12 0" /><path d="M12 4v1.5M4.6 8.1l1.1 1M19.4 8.1l-1.1 1" /></>,
  day: <><path d="M6 3v18" /><circle cx="6" cy="8" r="2.1" fill="var(--hole)" /><circle cx="6" cy="16" r="2.1" fill="var(--hole)" /><path d="M11.5 8H20M11.5 16H17" /></>,
  care: <><path d="M8 4.5h8M9 4.5c-3 3-3 8.500 0 12h6c3-3.500 3-9 0-12" /><path d="M10.500 20h3M12 2.500v2M12 16.500V20M12 9v3.500" /></>,
  album: <><rect x="3.500" y="5" width="17" height="14" rx="1.500" /><path d="m4 16.500 4.500-5 3.500 3.500 2.500-2.500 5.500 4.500" /><circle cx="15.800" cy="9.200" r="1.300" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  pen: <><path d="M4 20h4.500L19 9.500 14.500 5 4 15.500z" /><path d="m12.500 7 4.500 4.500" /></>,
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3" /></>,
  cam: <><path d="M4 8h3.500L9 5.500h6L16.500 8H20v11H4z" /><circle cx="12" cy="13" r="3.300" /></>,
  x: <path d="m6 6 12 12M18 6 6 18" />,
  check: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  right: <path d="m9 5 7 7-7 7" />,
  left: <path d="m15 5-7 7 7 7" />,
  down: <path d="m5 9 7 7 7-7" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3.500v2.300M12 18.200v2.300M3.500 12h2.300M18.200 12h2.300M6 6l1.600 1.600M16.400 16.400 18 18M18 6l-1.600 1.600M7.600 16.400 6 18" /></>,
  pause: <path d="M8.500 5.500v13M15.500 5.500v13" />,
  sound: <><path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4z" /><path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11" /></>,
  mute: <><path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4z" /><path d="m16 10 4 4M20 10l-4 4" /></>,
  phone: <path d="M6 3.500h3l1.500 4.500-2 1.500a12 12 0 0 0 6 6l1.500-2 4.500 1.500v3A2.500 2.500 0 0 1 18 20.500C10.500 20 4 13.500 3.500 6A2.500 2.500 0 0 1 6 3.500z" />,
  link: <path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1" />,
  eye: <><path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z" /><circle cx="12" cy="12" r="2.800" /></>,
  copy: <><rect x="8.500" y="8.500" width="11" height="11.500" rx="2" /><path d="M15.500 8.500V6a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7.500a2 2 0 0 0 2 2h2" /></>,
  trash: <path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 13h9l1-13M10.500 11v5M13.500 11v5" />,
  bell: <path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4" />,
  search: <><circle cx="11" cy="11" r="6.500" /><path d="m16 16 4.500 4.500" /></>,
  out: <path d="M13 4H6v16h7M10.500 12H21M17.500 8.500 21 12l-3.500 3.500" />,
  cal: <><rect x="4" y="5.500" width="16" height="14.500" rx="2" /><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4" /></>,
  split: <path d="M12 3v6m0 0-6 5v7m6-12 6 5v7" />,
  redo: <path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400M19.500 3.500V8H15" />,
  pill: <><rect x="2.800" y="8" width="18.400" height="8" rx="4" transform="rotate(-38 12 12)" /><path d="m9.500 9 5 6.200" /></>,
};
/** 아이콘은 모두 손으로 그린 24격자 선 그림 */
export const Icon = ({ n, size = 24 }: { n: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.700" strokeLinecap="round" strokeLinejoin="round" aria-hidden focusable="false">{P[n]}</svg>
);
export function SkyIcon({ k, size = 40 }: { k: Sky; size?: number }) {
  const bar = (x: number, y: number, w: number, o = 1) => <rect x={x} y={y} width={w} height="5" rx="2.5" fill="currentColor" opacity={o} />;
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden focusable="false">
      {k === 'clear' && <circle cx="20" cy="20" r="10.5" fill="var(--sun)" />}
      {k === 'cloud' && <><circle cx="23" cy="16" r="9" fill="var(--sun)" />{bar(6, 20, 20)}{bar(11, 25.5, 22)}</>}
      {k === 'grey' && <><circle cx="21" cy="13.500" r="7" fill="var(--sun)" opacity=".38" />{bar(10, 14, 20, 0.75)}{bar(5, 19.5, 24)}{bar(12, 25, 23, 0.85)}</>}
      {k === 'rain' && <>{bar(9, 9, 20, 0.8)}{bar(6, 14.5, 28)}<path d="M12 24l-1.500 7M20 24l-1.500 7M28 24l-1.500 7" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" /></>}
      {k === 'fog' && <>{bar(8, 8, 18, 0.35)}{bar(4, 15, 30, 0.55)}{bar(9, 22, 27, 0.8)}{bar(5, 29, 22, 0.5)}</>}
    </svg>
  );
}

type BP = ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'main' | 'soft' | 'line' | 'text' | 'icon' };
export const Btn = ({ look = 'soft', className = '', ...p }: BP) => <button type="button" {...p} className={`btn ${look} ${className}`} />;

// ── 시트 ─────────────────────────────────────────────────
export type SheetKey =
  | { k: 'capture'; text?: string; mic?: boolean }
  | { k: 'task'; id: string }
  | { k: 'stuck'; id: string }
  | { k: 'sky' }
  | { k: 'pause' }
  | { k: 'help' }
  | { k: 'later'; id: string }
  | { k: 'watch' }
  | { k: 'draft'; kind?: string; about?: string; id?: string }
  | { k: 'find'; id: string }
  | { k: 'day'; date: string }
  | { k: 'clinic' }
  | { k: 'preview' }
  | { k: 'pair' }
  | { k: 'push' };
let stack: { n: number; s: SheetKey }[] = [];
let sn = 0;
const ls = new Set<() => void>();
const emit = () => ls.forEach((f) => f());
export const useSheets = () => useSyncExternalStore((f) => (ls.add(f), () => void ls.delete(f)), () => stack);
/** 휴대폰의 뒤로 가기로도 닫히도록 기록에 한 칸을 쌓는다 */
export function openSheet(s: SheetKey): void {
  stack = [...stack, { n: ++sn, s }];
  history.pushState({ sheet: sn }, '');
  emit();
}
let after: (() => void) | null = null;
/** 닫힌 다음에 할 일은 then으로 넘긴다 (뒤로 가기가 끝나기 전에 주소를 바꾸면 엉킨다) */
export function closeSheet(then?: unknown): void {
  const f = typeof then === 'function' ? (then as () => void) : null;
  if (!stack.length) return f?.();
  after = f;
  history.back();
}
export function closeAll(then?: () => void): void {
  if (!stack.length) return then?.();
  const n = stack.length;
  stack = stack.slice(0, 1);
  after = then ?? null;
  history.go(-n);
}
export function swapSheet(s: SheetKey): void {
  stack = [...stack.slice(0, -1), { n: ++sn, s }];
  emit();
}
addEventListener('popstate', () => {
  if (stack.length) {
    stack = stack.slice(0, -1);
    emit();
    const f = after;
    after = null;
    f?.();
  }
});

export function Sheet({ title, children, foot, onClose = () => closeSheet(), wide }: { title: string; children: ReactNode; foot?: ReactNode; onClose?: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const drag = useRef<number | null>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`sheet ${wide ? 'wide' : ''}`}
      aria-labelledby={id}
      onCancel={(e) => (e.preventDefault(), onClose())}
      onPointerDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-in">
        <header
          onPointerDown={(e) => (drag.current = e.clientY)}
          onPointerUp={(e) => {
            if (drag.current !== null && e.clientY - drag.current > 60) onClose();
            drag.current = null;
          }}
        >
          <h2 id={id} tabIndex={-1}>{title}</h2>
          <Btn look="icon" aria-label="닫기" onClick={onClose}><Icon n="x" /></Btn>
        </header>
        <div className="sheet-body">{children}</div>
        {foot && <footer>{foot}</footer>}
      </div>
      <Toasts />
    </dialog>
  );
}

// ── 토스트 ───────────────────────────────────────────────
export function Toasts() {
  const t = useSyncExternalStore(subscribe, () => get().toast);
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => get().toast?.n === t.n && set({ toast: undefined }), t.undo ? 7000 : 4200);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div className="toasts" role="status">
      {t && (
        <div className="toast" key={t.n}>
          <span>{t.text}</span>
          {t.undo && <button type="button" onClick={() => (set({ toast: undefined }), t.undo!())}>되돌리기</button>}
        </div>
      )}
    </div>
  );
}

export function Toggle({ on, set: go, children, sub }: { on: boolean; set: (v: boolean) => void; children: ReactNode; sub?: string }) {
  return (
    <label className="toggle">
      <span>{children}{sub && <small>{sub}</small>}</span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => go(e.target.checked)} />
      <i aria-hidden />
    </label>
  );
}
export function Chips<T extends string>({ xs, on, pick, label }: { xs: { k: T; t: string }[]; on: T[]; pick: (k: T) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {xs.map((x) => <button type="button" key={x.k} className="chip" aria-pressed={on.includes(x.k)} onClick={() => pick(x.k)}>{x.t}</button>)}
    </div>
  );
}
export const More = ({ label, children, open = false }: { label: string; children: ReactNode; open?: boolean }) => {
  const [o, s] = useState(open);
  return (
    <section className="more">
      <button type="button" className="more-h" aria-expanded={o} onClick={() => s(!o)}>{label}<Icon n="down" size={18} /></button>
      {o && children}
    </section>
  );
};
/** 파일로 내려받기 */
type Saver = (name: string, data: Blob) => Promise<boolean>;
let saver: Saver | null = null;
export const useSaver = (f: Saver): void => void (saver = f);
export const canSave = (): boolean => !__DEMO__ || !!saver;
export async function saveFile(name: string, data: Blob): Promise<void> {
  if (saver) return void (await saver(name, data));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
export const copy = async (t: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    const a = document.createElement('textarea');
    a.value = t;
    a.style.cssText = 'position:fixed;opacity:0';
    (document.querySelector('dialog[open]') ?? document.body).append(a);
    a.select();
    const ok = document.execCommand('copy');
    a.remove();
    return ok;
  }
};
