import type { Page } from '@playwright/test'

export const NOON = '2027-01-06T16:10:00+09:00'
export const NIGHT = '2027-01-06T22:40:00+09:00'
/** 사흘 치 기록이 있는 사람으로 연다. */
export async function open(page: Page, iso = NOON, extra: Record<string, unknown> = {}) {
  await page.clock.install({ time: new Date(iso) })
  const now = +new Date(iso), D = 86400000
  const day = (off: number, n: number) => {
    const key = new Date(now - off * D + 9 * 3600000).toISOString().slice(0, 10)
    const at = +new Date(`${key}T09:00:00+09:00`)
    return [key, { key, opened: at, last: at + n * 6e5, thread: 2, posture: 'sit', skips: {}, pieces: Array.from({ length: n }, (_, i) => ({ id: `${key}${i}`, at: at + i * 6e5, thing: i ? 'face' : 'water', area: i ? 'wash' : 'eat', label: i ? '세수하고 로션 바르기' : '물 세 모금 마시기', how: 'did', level: 1, of: 4, mins: 5, est: 3 })) }]
  }
  const s = {
    v: 1, created: now - 5 * D, days: Object.fromEntries([day(0, 2), day(1, 3), day(3, 1)]),
    items: [{ id: 'mom', text: '엄마한테 답장', area: 'people', steps: [{ t: '엄마한테 답장', m: 6 }, { t: '두 줄로만 보내기', m: 2 }, { t: '그 대화창 열기', m: 0.3 }], created: now - D, touched: now - D }],
    knots: [], notes: [], phq: [], kind: [], active: null, safety: null,
    set: { sound: false, haptic: false, calm: false, big: false, dayStart: 5, lat: 37.57, lon: 126.98, hidden: [], push: false, asked: { med: 1, install: 1 } }, ...extra,
  }
  await page.addInitScript((x) => { if (!localStorage.getItem('haru')) localStorage.setItem('haru', JSON.stringify(x)) }, s)
  await page.goto('/')
  await page.getByRole('button', { name: '이미 했어요' }).waitFor()
}
