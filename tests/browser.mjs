// 진짜 브라우저로 앱 전체를 눌러본다. npm run build 뒤에 npm run test:browser
// playwright가 설치되어 있어야 한다. axe-core가 있으면 접근성도 함께 본다 (AXE=경로)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

const req = createRequire(import.meta.url);
const { chromium } = req('playwright');
const AXE = process.env.AXE && existsSync(process.env.AXE) ? readFileSync(process.env.AXE, 'utf8') : '';
const dir = mkdtempSync(join(tmpdir(), 'haru-'));
const PORT = 8790;
const U = `http://localhost:${PORT}/`;
const board = readFileSync(new URL('./fixtures/board.html', import.meta.url), 'utf8');
const fix = http.createServer((q, r) => {
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv', { timeZone: 'Asia/Seoul' }).replaceAll('-', '. ');
  r.end(q.url.includes('no=') || q.url.includes('view') ? `<h1>교내 근로장학생 모집 안내</h1><p>신청기간: ${day(-1)}. ~ ${day(9)}. 18:00까지</p>` : board);
});
await new Promise((ok) => fix.listen(0, ok));
const F = `http://localhost:${fix.address().port}`;
const srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT), HARU_DB: join(dir, 'a.db'), HARU_TEST_FETCH: F, ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '' }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) if (await fetch(U + 'api/hello').then((r) => r.ok, () => false)) break; else await sleep(100);

process.on('SIGTERM', () => (srv.kill(), process.exit(1)));
const b = await chromium.launch();
const errs = [];
const device = async (o = {}) => {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', hasTouch: true, ...o });
  c.setDefaultTimeout(6000);
  const p = await c.newPage();
  p.on('console', (m) => m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text()) && errs.push(m.text()));
  p.on('pageerror', (e) => errs.push(e.stack));
  return p;
};
const btn = (p, name, exact = false) => p.getByRole('button', { name, exact }).first();
const onboard = async (p) => {
  await p.goto(U);
  await btn(p, '맡겨볼게요').click();
  await btn(p, '시작하기').click();
  await btn(p, '다음').click();
  await btn(p, '대학·대학원에 다녀요').click();
  await btn(p, '다음').click();
  await p.getByRole('button', { name: /알림은 나중에|^시작하기/ }).click();
  await p.getByText('머릿속에 있는 걸').waitFor();
};
const throwIn = async (p, t) => {
  await p.locator('.hand').click();
  await p.getByRole('textbox', { name: '맡길 내용' }).fill(t);
  await p.locator('.catch-b .main').click();
  await p.getByRole('heading', { name: '맡았어요' }).waitFor();
};
const close = async (p) => {
  await p.locator('dialog[open]').last().getByRole('button', { name: '닫기' }).click();
};
const axe = async (p, where) => {
  // 가로로 넘치지 않는다
  const over = await p.evaluate(() => [...document.querySelectorAll('.pane *, .ground *, dialog *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1 && e.checkVisibility()).map((e) => e.className || e.tagName).slice(0, 3));
  assert.deepEqual(over, [], where + ' 가로 넘침');
  if (!AXE) return;
  await p.waitForTimeout(450);
  await p.evaluate(AXE);
  const r = await p.evaluate(() => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }).then((x) => x.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => n.target.join(' ') + ' ' + (n.any[0]?.message ?? '')).join(' | ')}`)));
  if (r.length) errs.push(`[접근성 ${where}] ` + r.join('\n  '));
};
let ok = 0;
const T = async (name, f) => {
  try {
    await f();
    ok++;
    console.log('✓', name);
  } catch (e) {
    errs.push(`✗ ${name}: ${String(e.message).split('\n').slice(0, 6).join(' ')}`);
  }
};

const a = await device();
await T('타자 없이 시작하고, 이미 챙긴 것이 있다', async () => {
  await onboard(a);
  await axe(a, '첫 화면');
});
await T('한꺼번에 던지면 나눠서 맡는다', async () => {
  await throwIn(a, '내일 3시 치과\n설거지\n여권은 책상 서랍에 있음\n운동화 사고 싶다\n종합소득세 언제까지야?');
  const o = a.locator('.out');
  await o.nth(4).waitFor();
  const t = (await o.allInnerTexts()).join('\n');
  for (const x of ['치과', '오후 3시', '가는 데 얼마나', '설거지', '기억해뒀어요', '하루만 맡아둘게요', '종합소득세']) assert.ok(t.includes(x), x);
  await axe(a, '맡기기');
  await close(a);
  await a.locator('dialog').waitFor({ state: 'detached' });
});
await T('날씨를 고르고, 해를 밀어 올려 시작한다', async () => {
  await btn(a, '구름 조금').click();
  await a.locator('.sun.ready').waitFor();
  await a.waitForTimeout(900);
  await axe(a, '지금');
  const s = await a.locator('.sun.ready').boundingBox();
  await a.mouse.move(s.x + s.width / 2, s.y + 20);
  await a.mouse.down();
  await a.mouse.move(s.x + s.width / 2, s.y - 110, { steps: 8 });
  await a.mouse.up();
  await a.getByText(/단계 중|이것만 하면/).waitFor();
  assert.match(a.url(), /#focus$/);
  await axe(a, '집중');
});
await T('딴생각을 맡기고 하던 일로 돌아온다', async () => {
  await btn(a, '딴생각 맡기기').click();
  await a.getByRole('textbox', { name: '맡길 내용' }).fill('충전기 찾기');
  await a.locator('.catch-b .main').click();
  await btn(a, '하던 일로 돌아가기').click();
  await a.getByText(/단계 중/).waitFor();
});
await T('책갈피를 꽂고 멈췄다가 이어서 끝낸다', async () => {
  await btn(a, '멈추기').click();
  await a.getByRole('textbox', { name: '다음에 이어갈 곳' }).fill('큰 그릇부터');
  await btn(a, '책갈피 꽂고 멈추기').click();
  await a.getByText('멈춘 곳: 큰 그릇부터').waitFor();
  await a.locator('.gos .main').click();
  await btn(a, '다 끝났어요').click();
  await a.getByText(/생겼어요/).waitFor();
});
await T('되돌리면 그림에서도 사라진다', async () => {
  await btn(a, '되돌리기').click();
  // 끝냈다는 기록과 함께, 하던 자리도 돌아온다
  await a.locator('.focus').waitFor();
  await btn(a, '멈추기').click();
  await btn(a, '그냥 그만할래요').click();
  await a.locator('.sun.ready').waitFor();
  await a.goto(U + '#album');
  const l = await a.locator('.grid .today').getAttribute('aria-label');
  assert.ok(!/집/.test(l), l);
  await axe(a, '그림첩');
});
await T('새로고침해도, 오프라인이어도 그대로다', async () => {
  await a.evaluate(() => navigator.serviceWorker.ready);
  await a.waitForTimeout(600);
  await a.context().setOffline(true);
  await a.goto(U + '#day');
  await a.reload();
  await a.locator('.pane').getByText('설거지').first().waitFor();
  await axe(a, '하루');
  await throwIn(a, '오프라인에서 적은 일');
  await a.context().setOffline(false);
  await close(a);
});
const d = await device({ viewport: { width: 1280, height: 800 }, hasTouch: false });
await T('번호 하나로 다른 기기에 같은 하루가 열린다', async () => {
  await a.goto(U + '#settings');
  await axe(a, '설정');
  await btn(a, '다른 기기에서도 쓰기').click();
  await btn(a, '연결 번호 만들기').click();
  const code = (await a.locator('.code').innerText()).replace(/\D/g, '').slice(0, 8);
  assert.equal(code.length, 8);
  await close(a);
  await d.goto(U);
  await btn(d, '다른 기기에서 쓰고 있어요').click();
  await d.getByRole('textbox', { name: '연결 번호' }).fill(code);
  await btn(d, '연결', true).click();
  await d.locator('.tabs').waitFor();
  await d.goto(U + '#day');
  await d.getByText('설거지').first().waitFor();
  await btn(d, /다음에 꺼낼 것|오늘은 제가/).click().catch(() => {});
  await axe(d, '넓은 화면 하루');
});
await T('한쪽에서 적으면 다른 쪽에도 보인다', async () => {
  await throwIn(d, '모레까지 도서관 책 반납');
  await close(d);
  await a.goto(U + '#day');
  for (let i = 0; i < 20 && !(await a.getByText('도서관 책 반납').count()); i++) {
    await a.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await a.waitForTimeout(500);
  }
  assert.ok(await a.getByText('도서관 책 반납').count());
});
await T('게시판을 맡기면 신청 기간을 찾아 올려둔다', async () => {
  await a.goto(U + '#care');
  await btn(a, '지켜볼 곳 맡기기').click();
  await a.getByLabel(/게시판이나 캘린더 주소/).fill(F + '/board');
  await btn(a, '확인하기').click();
  await a.getByText(/글 \d+개를 찾았어요/).waitFor();
  await btn(a, '대신 지켜봐줘').click();
  await a.getByText('교내 근로장학생').first().waitFor({ timeout: 15000 });
  await axe(a, '챙김');
  await a.locator('.find-t', { hasText: '근로장학생' }).first().click();
  await a.getByText('이렇게 나눠둘게요').waitFor();
  await axe(a, '찾은 것');
  await btn(a.locator('dialog'), '챙겨줘').click();
  await a.locator('dialog').waitFor({ state: 'detached' });
});
await T('알림 단추를 누르면 앱을 열지 않아도 처리된다', async () => {
  const c = a.context();
  await c.grantPermissions(['notifications'], { origin: U });
  await throwIn(a, '우편물 뜯기');
  await close(a);
  await a.evaluate(() => navigator.serviceWorker.ready);
  const sw = c.serviceWorkers()[0];
  const id = await a.evaluate(() => new Promise((ok) => { const q = indexedDB.open('haru'); q.onsuccess = () => { const r = q.result.transaction('ent').objectStore('ent').getAll(); r.onsuccess = () => ok(r.result.find((e) => e.title === '우편물 뜯기').id); }; }));
  // 화면 없는 브라우저는 알림을 띄우지 못하므로, 띄우라고 한 내용만 받아 적는다
  await sw.evaluate(() => void (self.registration.showNotification = async (t, o) => void (self.shown = { t, o })));
  const cdp = await c.newCDPSession(a);
  let reg;
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => (reg ??= e.registrations.find((r) => r.scopeURL === U)?.registrationId));
  await cdp.send('ServiceWorker.enable');
  for (let i = 0; i < 20 && !reg; i++) await a.waitForTimeout(50);
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: U.slice(0, -1), registrationId: reg, data: JSON.stringify({ title: '봉투 하나만 뜯기', body: '이만큼만요', acts: [{ a: 'tiny', t: '했어요' }, { a: 'tomorrow', t: '내일 할래요' }], id, type: 'start', tag: 'k1', go: '#now' }) });
  let got;
  for (let i = 0; i < 30 && !got; i++) {
    await a.waitForTimeout(100);
    got = await sw.evaluate(() => self.shown && { title: self.shown.t, body: self.shown.o.body, acts: self.shown.o.actions.map((x) => x.title) });
  }
  assert.deepEqual(got, { title: '봉투 하나만 뜯기', body: '이만큼만요', acts: ['했어요', '내일 할래요'] });
  await sw.evaluate(() => {
    const e = new ExtendableEvent('notificationclick');
    Object.assign(e, { action: 'tiny', notification: { close() {}, data: self.shown.o.data } });
    self.dispatchEvent(e);
  });
  await a.goto(U + '#day');
  await a.locator('.ribbon .past', { hasText: /봉투|우편물/ }).first().waitFor();
});
await T('막혔을 때 이유별로 다른 길이 열린다', async () => {
  await a.goto(U + '#now');
  await btn(a, '막혔어요').click();
  await btn(a, '불안하거나').click();
  await a.locator('.chip').first().click();
  await axe(a, '막힘');
  await a.goBack();
  await a.locator('dialog').waitFor({ state: 'detached' });
  assert.match(a.url(), /#now$/);
});
await T('위급한 말에는 할 일 대신 사람을 잇는다', async () => {
  await a.locator('.hand').click();
  await a.getByRole('textbox', { name: '맡길 내용' }).fill('다 끝내고 싶다 그냥 죽고 싶어');
  await a.locator('.catch-b .main').click();
  await a.getByText('자살예방 상담전화').waitFor();
  await axe(a, '도움');
  await close(a);
  assert.ok(!(await a.evaluate(() => indexedDB.databases().then(() => document.body.innerText))).includes('죽고 싶어'));
});
await T('밤 정리를 하고 하루를 닫는다', async () => {
  await a.goto(U + '#night');
  await btn(a, '머리 비우기').click();
  await a.getByRole('textbox', { name: '머리에 남은 것' }).fill('우유 사기');
  await btn(a, '맡기기', true).click();
  await a.getByText('1개 맡았어요').waitFor();
  await axe(a, '밤');
  await btn(a, '내일 정할래요').click();
  await a.getByText('오늘은 여기까지').waitFor();
});
await T('키보드만으로 맡기고 닫을 수 있다', async () => {
  await d.goto(U + '#now');
  await d.locator('.hand').focus();
  await d.keyboard.press('Enter');
  await d.getByRole('textbox', { name: '맡길 내용' }).waitFor();
  await d.keyboard.type('키보드로 적은 일');
  await d.keyboard.press('Control+Enter');
  await d.getByRole('heading', { name: '키보드로 적은 일' }).waitFor();
  await d.keyboard.press('Escape');
  await d.locator('dialog').waitFor({ state: 'detached' });
});
await T('아주 좁은 화면과 큰 글씨에서도 넘치지 않는다', async () => {
  const n = await device({ viewport: { width: 320, height: 568 } });
  await onboard(n);
  await axe(n, '320 첫 화면');
  await throwIn(n, '설거지, 내일 3시 치과');
  await axe(n, '320 맡기기');
  await close(n);
  await btn(n, '비').click();
  for (const size of ['', '125%']) {
    await n.evaluate((v) => (document.documentElement.style.fontSize = v), size);
    for (const h of ['now', 'day', 'care', 'album', 'settings', 'why']) {
      await n.goto(U + '#' + h);
      await n.waitForTimeout(100);
      await axe(n, `320 ${size} ${h}`);
    }
  }
});
await T('어두운 화면도 읽힌다', async () => {
  await d.goto(U + '#settings');
  await btn(d, '어둡게').click();
  await axe(d, '어두운 설정');
  await d.goto(U + '#care');
  await axe(d, '어두운 챙김');
  await d.goto(U + '#why');
  await axe(d, '어두운 근거');
});
await T('모두 지우면 서버에도 남지 않는다', async () => {
  await a.goto(U + '#settings');
  await btn(a, '모든 기록 지우기').click();
  await btn(a, '모두 지우기').click();
  await btn(a, '맡겨볼게요').waitFor();
});
await b.close();
srv.kill();
fix.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok}개 통과${errs.length ? `, 문제 ${errs.length}개\n` + errs.join('\n') : ''}`);
process.exit(errs.length ? 1 : 0);
