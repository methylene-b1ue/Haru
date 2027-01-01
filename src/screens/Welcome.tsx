import { useMemo, useState } from 'react';
import type { Hardship, Profile, Role } from '../../shared/types.ts';
import * as A from '../../shared/act.ts';
import { civicDue } from '../../shared/civic.ts';
import { housekeeping } from '../../shared/remote.ts';
import { dday } from '../../shared/time.ts';
import { act, ApiError, get, hasServer, join, now as nowOf, useSnap } from '../store.ts';
import { Btn, Chips, openSheet } from '../ui.tsx';
import { Logo } from '../Logo.tsx';
import { PushBody } from './sheets.tsx';

export const HARDS: { k: Hardship; t: string }[] = [
  { k: 'start', t: '시작하기' }, { k: 'forget', t: '잊지 않기' }, { k: 'time', t: '시간 감 잡기' }, { k: 'energy', t: '기운 내기' }, { k: 'overwhelm', t: '벅차지 않기' },
  { k: 'sleep', t: '제때 자고 일어나기' }, { k: 'admin', t: '서류와 신청' }, { k: 'reply', t: '답장하기' }, { k: 'home', t: '집 돌보기' }, { k: 'impulse', t: '충동 참기' },
];
export const ROLES: { k: Role; t: string }[] = [
  { k: 'student', t: '대학·대학원에 다녀요' }, { k: 'worker', t: '직장에 다녀요' }, { k: 'freelance', t: '프리랜서·사업을 해요' }, { k: 'jobless', t: '일을 찾고 있어요' }, { k: 'renter', t: '전월세로 살아요' },
  { k: 'home', t: '내 집이 있어요' }, { k: 'car', t: '차가 있어요' }, { k: 'parent', t: '아이를 키워요' }, { k: 'license', t: '운전면허가 있어요' }, { k: 'passport', t: '여권이 있어요' },
];
export const flip = <T,>(xs: T[], x: T): T[] => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
/** 고른 어려움이 앱의 기본값을 바꾼다 */
export function tuned(hard: Hardship[]): Partial<Profile> {
  const low = hard.includes('energy');
  return { hard, care: { meal: low, water: low, wash: low || hard.includes('home'), move: low }, budget: hard.includes('overwhelm') ? 4 : 6 };
}
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toM = (v: string) => +v.slice(0, 2) * 60 + +v.slice(3);

export function Hours() {
  const { s } = useSnap();
  const put = (p: Partial<Profile>) => act(A.setMe(s, p));
  return (
    <div className="hours">
      <label>일어나는 때<input className="field" type="time" value={hhmm(s.me.wake)} onChange={(e) => e.target.value && put({ wake: toM(e.target.value) })} /></label>
      <label>자는 때<input className="field" type="time" value={hhmm(s.me.sleep)} onChange={(e) => { if (!e.target.value) return; const m = toM(e.target.value); put({ sleep: m === 0 ? 1440 : m }); }} /></label>
    </div>
  );
}

/** 타자 한 번 없이, 세 번째 화면에서 이미 무언가를 챙겨준다 */
export function Welcome({ i, go }: { i: number; go: (n: number) => void }) {
  const { s, now, invite, vapid } = useSnap();
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const me = s.me;
  const found = useMemo(() => civicDue({ ...me, onboarded: now }, now).filter((h) => h.item.who.length), [me, now]);
  const put = (p: Partial<Profile>) => act(A.setMe(get().s, p));
  const done = async () => {
    setErr('');
    if (hasServer() && get().link === 'none') {
      try {
        await join(code.trim() || undefined);
      } catch (e) {
        if (invite && e instanceof ApiError && e.status === 403) return setErr('초대 코드를 확인해 주세요.');
        /* 서버 없이도 쓸 수 있다 */
      }
    }
    const n = nowOf();
    put({ onboarded: n });
    act(housekeeping(get().s, n));
    act(A.seen(get().s, n));
    location.hash = '#now';
  };
  return (
    <div className="now welcome">
      <section className="ground" key={i}>
        {i === 0 && (
          <>
            <h1 className="brand"><Logo />하루</h1>
            <p className="first">해야 할 일을 대신 기억하고, 알아보고, 작게 나눠서 딱 하나씩만 건네는 매니저예요.</p>
            <div className="gos"><Btn look="main" onClick={() => go(1)}>맡겨볼게요</Btn></div>
            {__DEMO__ && <div className="quiet"><Btn look="text" onClick={() => void import('../demo.ts').then((d) => (d.sample(), (location.hash = '#now')))}>한 달 쓴 모습부터 볼래요</Btn></div>}
            {vapid && <div className="quiet"><Btn look="text" onClick={() => openSheet({ k: 'pair' })}>다른 기기에서 쓰고 있어요</Btn></div>}
          </>
        )}
        {i === 1 && (
          <>
            <p className="why">세 가지만 물어볼게요</p>
            <h1>뭐가 좀 쉬워지면 좋겠어요?</h1>
            <Chips label="쉬워지면 좋을 것" xs={HARDS} on={me.hard} pick={(k) => put(tuned(flip(me.hard, k)))} />
            <div className="gos"><Btn look="main" onClick={() => go(2)}>{me.hard.length ? '다음' : '잘 모르겠어요, 다음'}</Btn></div>
          </>
        )}
        {i === 2 && (
          <>
            <h1>어떤 생활을 하고 있어요?</h1>
            <Chips label="생활" xs={ROLES} on={me.roles} pick={(k) => put({ roles: flip(me.roles, k) })} />
            <div className="found" aria-live="polite">
              {found.length > 0 ? <><p><b>벌써 {found.length}개 찾았어요</b></p><ul>{found.slice(0, 3).map((h) => <li key={h.key}><span>{h.title}</span><b>{h.guess ? `예년 ${+h.end.slice(5, 7)}월` : dday(h.end, now)}</b></li>)}</ul></> : <p>고르면 챙겨야 할 신청과 마감을 바로 찾아볼게요.</p>}
            </div>
            <div className="gos"><Btn look="main" onClick={() => go(3)}>다음</Btn></div>
          </>
        )}
        {i === 3 && (
          <>
            <h1>언제 말 걸어도 괜찮아요?</h1>
            <Hours />
            <p className="first">약속과 약, 진짜 마감은 꼭. 나머지는 하루 {me.budget}번 안에서만 말 걸게요. 대답이 없으면 더 작게 물어보고, 세 번이면 그만해요.</p>
            {invite && <input className="field on-dark" value={code} onChange={(e) => setCode(e.target.value)} placeholder="초대 코드" aria-label="초대 코드" />}
            {err && <p className="err" role="alert">{err}</p>}
            <div className="gos welcome-push"><PushBody then={() => void done()} /><Btn look={__DEMO__ ? 'main' : 'text'} onClick={() => void done()}>{__DEMO__ || get().push === 'on' ? '시작하기' : '알림은 나중에'}</Btn></div>
          </>
        )}
      </section>
    </div>
  );
}
