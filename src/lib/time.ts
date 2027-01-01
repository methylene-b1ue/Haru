export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

const p2 = (n: number) => String(n).padStart(2, '0');

export const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const hm = (d: Date) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

/** 새벽 2시는 아직 '오늘'이다. 하루는 자정이 아니라 dayStart 시에 바뀐다. */
export function dayKey(t: number, dayStart = 4): string {
  const d = new Date(t);
  if (d.getHours() < dayStart) d.setDate(d.getDate() - 1);
  return ymd(d);
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

export const diffDays = (a: string, b: string) =>
  Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / DAY);

/** 'YYYY-MM-DD' 하루 안에서 'HH:MM'이 가리키는 실제 시각. dayStart 이전이면 다음 날 새벽. */
export function atTime(date: string, time: string, dayStart = 4): number {
  const d = parseYmd(date);
  const [h, m] = time.split(':').map(Number);
  if (h < dayStart) d.setDate(d.getDate() + 1);
  d.setHours(h, m, 0, 0);
  return d.getTime();
}

export const WD = ['일', '월', '화', '수', '목', '금', '토'];

export function clock(t: number | Date): string {
  const d = new Date(t);
  const h = d.getHours();
  const label = h < 5 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : h < 21 ? '저녁' : '밤';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${label} ${h12}:${p2(d.getMinutes())}`;
}

export function dateLabel(s: string, today: string): string {
  const n = diffDays(today, s);
  if (n === 0) return '오늘';
  if (n === 1) return '내일';
  if (n === 2) return '모레';
  if (n === -1) return '어제';
  const d = parseYmd(s);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일`;
}

/** 사람이 말하듯. 1분 미만은 '잠깐'. */
export function span(ms: number): string {
  const m = Math.max(0, Math.round(ms / MIN));
  if (m < 1) return '잠깐';
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h >= 24) return `${Math.floor(h / 24)}일`;
  return r ? `${h}시간 ${r}분` : `${h}시간`;
}

/** 받침에 따라 조사를 고른다: josa('물','을','를') → '물을' */
export function josa(word: string, withBatchim: string, without: string): string {
  const c = word.charCodeAt(word.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) return word + ((c - 0xac00) % 28 ? withBatchim : without);
  if (/[013678]$/.test(word)) return word + withBatchim;
  return word + without;
}
