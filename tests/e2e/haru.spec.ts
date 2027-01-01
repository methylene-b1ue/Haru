import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { NIGHT, NOON, open } from './seed'

const tap = (p: Page, name: string | RegExp) => p.getByRole('button', { name }).first().click()

test('처음 연 사람이 누운 채로 첫 조각을 꿰매고, 다시 열어도 남아 있다', async ({ page }) => {
  await page.clock.install({ time: new Date(NOON) })
  await page.goto('/')
  await tap(page, '누워 있어요')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('발가락 꼼지락거리기')
  await tap(page, '발가락부터 할게요')
  await tap(page, '했어요')
  await tap(page, '여기까지도 충분해요') // 한 단계에서 멈춰도 한 조각이다
  await page.clock.runFor(3000)
  await expect(page.getByText('오늘의 첫 조각이에요', { exact: false })).toBeVisible()
  await page.clock.runFor(500)
  await page.reload()
  await tap(page, '더 보기')
  await tap(page, /^오늘/)
  await expect(page.getByText('발가락 꼼지락거렸어요').first()).toBeVisible()
})

test('단추로도, 끌어서도 일이 접힌다', async ({ page }) => {
  await open(page)
  const h = page.locator('.now h1').first()
  while (await page.getByRole('button', { name: '펼치기' }).count()) { await tap(page, '펼치기') }
  const big = await h.textContent()
  await tap(page, '더 작게')
  await page.clock.runFor(1200)
  await expect(page.locator('.fold-box')).toHaveCount(0)
  const mid = await h.textContent()
  expect(mid).not.toBe(big)
  if (await page.getByRole('button', { name: '더 작게' }).isEnabled()) {
    const b = (await h.boundingBox())!
    await page.mouse.move(b.x + 40, b.y); await page.mouse.down(); await page.mouse.move(b.x + 40, b.y + 200, { steps: 8 }); await page.mouse.up()
    await page.clock.runFor(1200)
    await expect(page.locator('.fold-box')).toHaveCount(0)
    expect(await h.textContent()).not.toBe(mid)
  }
})

test('쏟아 놓은 말을 알아듣고 제자리에 둔다', async ({ page }) => {
  await open(page)
  await tap(page, '꺼내기')
  await page.getByLabel('머릿속에 있는 것').fill('내일 3시 치과\n금요일까지 세금, 빨래')
  await tap(page, '꺼내 놓기')
  await expect(page.getByText('1월 7일 목요일 오후 3시에 묶어 뒀어요')).toBeVisible()
  await expect(page.getByText('1월 8일 금요일까지, 때가 되면 꺼내 줄게요')).toBeVisible()
  await tap(page, '다 꺼냈어요')
  await expect(page.getByText('치과까지')).toHaveCount(0) // 내일 일은 오늘 화면에 끼어들지 않는다
})

for (const [where, go] of [
  ['꺼내기', async (p: Page) => { await tap(p, '꺼내기'); await p.getByLabel('머릿속에 있는 것').fill('그냥 죽고 싶다'); await tap(p, '꺼내 놓기') }],
  ['자책', async (p: Page) => { await tap(p, '막혔어요'); await tap(p, /자책이/); await p.getByLabel('직접 적기').fill('사라지고 싶어'); await tap(p, '이 말이에요') }],
  ['밤 한 줄', async (p: Page) => { await tap(p, '하루 맺기'); await p.getByLabel('오늘에 대해 한 줄').fill('자살 생각이 난다'); await tap(p, '다음') }],
  ['이미 했어요', async (p: Page) => { await tap(p, '이미 했어요'); await p.getByLabel('직접 적기').fill('살기 싫다는 생각'); await tap(p, '넣기') }],
  ['진료 메모', async (p: Page) => { await tap(p, '더 보기'); await tap(p, /^진료 메모/); await p.getByLabel('의사에게 하고 싶은 말').fill('요즘 죽고 싶을 때가 있어요'); await tap(p, '적기') }],
  ['접기', async (p: Page) => { await tap(p, '막혔어요'); await tap(p, /너무 커 보여요/); await p.getByLabel('커 보이는 일').fill('그냥 사라지고 싶다'); await tap(p, '접어 볼게요') }],
] as const) test(`위험한 말이 보이면 바로 109로 잇는다: ${where}`, async ({ page }) => {
  await open(page, NIGHT)
  await go(page)
  await expect(page.locator('a[href="tel:109"]')).toBeVisible()
  await expect(page.locator('a[href="sms:109"]')).toBeVisible()
  await expect(page.locator('a[href="tel:119"]')).toBeVisible()
})

test('위험한 줄과 함께 적은 다른 할 일은 잃지 않는다', async ({ page }) => {
  await open(page)
  await tap(page, '꺼내기')
  await page.getByLabel('머릿속에 있는 것').fill('우유 사기\n죽고 싶다')
  await tap(page, '꺼내 놓기')
  await expect(page.locator('a[href="tel:109"]')).toBeVisible()
  await tap(page, '뒤로'); await tap(page, '바구니 보기')
  await expect(page.getByText('우유 사기')).toBeVisible()
  await expect(page.getByText('죽고 싶다')).toHaveCount(0)
})

test('꺼내다가 닫혀도 쓰던 글이 남는다', async ({ page }) => {
  await open(page)
  await tap(page, '꺼내기')
  await page.getByLabel('머릿속에 있는 것').fill('세탁소에 코트')
  await page.reload()
  await tap(page, '꺼내기')
  await expect(page.getByLabel('머릿속에 있는 것')).toHaveValue('세탁소에 코트')
  await tap(page, '꺼내 놓기')
  await page.reload()
  await tap(page, '꺼내기')
  await expect(page.getByLabel('머릿속에 있는 것')).toHaveValue('')
})

test('인터넷이 끊겨도 열리고 기록된다', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready; if (!navigator.serviceWorker.controller) await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r)) })
  await context.setOffline(true)
  await page.reload()
  await tap(page, '서 있어요')
  await expect(page.locator('.now h1').first()).toBeVisible()
  await tap(page, '이미 했어요'); await tap(page, '물 마셨어요'); await tap(page, /조각 꿰매기/)
  await expect(page.locator('.is-sewn')).toBeVisible()
  await context.setOffline(false)
})

test('홈 화면 바로가기와 공유하기로 곧장 들어온다', async ({ page }) => {
  await page.goto('/?go=stuck')
  await expect(page.getByRole('heading', { name: '어디서 막혔어요?' })).toBeVisible()
  await page.goto('/?text=' + encodeURIComponent('수요일 11시 상담'))
  await expect(page.getByLabel('머릿속에 있는 것')).toHaveValue('수요일 11시 상담')
  expect(new URL(page.url()).search).toBe('')
})

test('기록을 파일로 옮겼다가 다시 가져온다', async ({ page }) => {
  await open(page)
  await tap(page, '더 보기'); await tap(page, /^설정/)
  const [d] = await Promise.all([page.waitForEvent('download'), tap(page, '파일로 옮기기')])
  const file = await d.path()
  await tap(page, '기록 모두 지우기')
  await tap(page, /지울게요|모두 지우기$/)
  await page.goto('/')
  await expect(page.getByRole('button', { name: '누워 있어요' })).toBeVisible()
  await tap(page, '더 보기'); await tap(page, /^설정/)
  await page.locator('input[type=file]').setInputFiles(file)
  await page.clock.runFor(500)
  await page.goto('/')
  await tap(page, '더 보기'); await tap(page, /^바구니/)
  await expect(page.getByText('엄마한테 답장')).toBeVisible()
})

test('몰아세우는 말이 어디에도 없다', async ({ page }) => {
  await open(page)
  const see = async () => expect(await page.locator('main').innerText()).not.toMatch(/실패|달성|완료율|연속 \d|밀렸|\d+ ?%|놓쳤|못 했어요/)
  await see()
  for (const m of [/^오늘/, /^하루첩/, /^바구니/, /^약과 약속/, /^나 사용설명서/, /^진료 메모/]) { await tap(page, '더 보기'); await tap(page, m); await see(); await page.goBack(); await page.goBack() }
})

const PATHS: Record<string, (string | RegExp)[]> = {
  홈: [], 막혔어요: ['막혔어요'], 뽑기: ['막혔어요', /뭐부터/], 접기: ['막혔어요', /너무 커/, '엄마한테 답장'], 대신쓰기: ['막혔어요', /무섭거나/, '늦을 것 같아요'], 자책: ['막혔어요', /자책이/, '또 미뤘어'],
  꺼내기: ['꺼내기'], 이미: ['이미 했어요'], 오늘: ['더 보기', /^오늘/], 하루첩: ['더 보기', /^하루첩/], 바구니: ['더 보기', /^바구니/, /엄마한테 답장/], 약속: ['더 보기', /^약과 약속/, /약속 묶기/], 설명서: ['더 보기', /^나 사용설명서/],
  진료: ['더 보기', /^진료 메모/], 문항: ['더 보기', /^진료 메모/, '아홉 문항 답하기'], 근거: ['더 보기', /^방법과 근거/], 설정: ['더 보기', /^설정/], 위기: ['더 보기', /^지금 위험할 때/], 하는중: ['할게요'],
}
const ALL = Object.entries(PATHS)
for (const [when, iso] of [['낮', NOON], ['밤', NIGHT]] as const) for (const part of [0, 1, 2]) test(`모든 화면이 읽기 쉽고 넘치지 않는다: ${when} ${part + 1}/3 @모든크기`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, iso)
  for (const [name, steps] of ALL.filter((_, i) => i % 3 === part)) {
    await page.goto('/')
    for (const s of steps) await tap(page, s)
    await page.clock.runFor(300)
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
    expect.soft(over, `${name} 가로 넘침`).toBeLessThanOrEqual(1)
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()
    expect.soft(r.violations.map((v) => `${v.id}: ${v.nodes[0].html.slice(0, 90)}`), name).toEqual([])
  }
})
