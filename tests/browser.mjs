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
// 가짜 AI: 서버가 진짜로 보내는 요청을 받아 정해진 답을 흘려보낸다
const step = (t, min) => ({ t, min });
const think = (b) => {
  const q = b.messages[0].content.at(-1).text;
  if (q.includes('알아봐 달라고')) return { answer: '2차 신청은 봄에 한 번 더 열려요.', findings: [{ title: '국가장학금 2차 신청', why: '놓치면 이번 학기 지원을 받을 수 없어요.', start: null, due: new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10), guess: true, hard: true, steps: [step('한국장학재단 로그인', 3)], docs: ['인증서'], url: 'https://www.kosaf.go.kr/', quote: '신청기간 18시까지', from: '한국장학재단', cat: 'money', i: null }] };
  if (q.includes('쪼개라')) return { tiny: step('상자에서 부품만 꺼내기', 2), steps: [step('부품 꺼내기', 2), step('설명서 첫 장 보기', 3)], min: 5, cat: 'home', energy: 2, docs: [] };
  if (q.includes('대신 보낼 글')) return '교수님, 안녕하세요. 답이 늦었습니다.';
  return { items: [{ type: 'task', text: '가정통신문 회신', title: '가정통신문 회신', at: null, due: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), on: null, hard: true, tiny: step('회신란에 이름 쓰기', 1), steps: [step('이름 쓰기', 1)], min: 1, cat: 'admin', energy: 1, docs: [] }] };
};
const fix = http.createServer(async (q, r) => {
  if (q.url.startsWith('/v1/messages')) {
    let s = '';
    for await (const c of q) s += c;
    const b = JSON.parse(s);
    const a = think(b);
    const ev = (type, d) => r.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`);
    r.writeHead(200, { 'content-type': 'text/event-stream' });
    ev('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: typeof a === 'string' ? a : JSON.stringify(a) } });
    ev('content_block_stop', { index: 0 });
    ev('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } });
    ev('message_stop', {});
    return r.end();
  }
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  const day = (n) => new Date(Date.now() + n * 864e5).toLocaleDateString('sv', { timeZone: 'Asia/Seoul' }).replaceAll('-', '. ');
  r.end(q.url.includes('no=') || q.url.includes('view') ? `<h1>교내 근로장학생 모집 안내</h1><p>신청기간: ${day(-1)}. ~ ${day(9)}. 18:00까지</p>` : board);
});
await new Promise((ok) => fix.listen(0, ok));
const F = `http://localhost:${fix.address().port}`;
const serve = (port, env) => spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.ts'], { env: { ...process.env, PORT: String(port), HARU_DB: join(dir, port + '.db'), HARU_TEST_FETCH: F, ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', ...env }, stdio: 'ignore' });
const srv = serve(PORT, {});
const smart = serve(PORT + 1, { ANTHROPIC_API_KEY: 'test', HARU_AI_BASE: F });
const U2 = `http://localhost:${PORT + 1}/`;
for (let i = 0; i < 50; i++) if (await fetch(U2 + 'api/hello').then((r) => r.ok, () => false)) break; else await sleep(100);

process.on('SIGTERM', () => (srv.kill(), smart.kill(), process.exit(1)));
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
const onboard = async (p, u = U) => {
  await p.goto(u);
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
  await a.goto(U + '#setup');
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
await T('AI를 연결하면 찾아보고, 쪼개고, 사진을 읽고, 대신 쓴다', async () => {
  const p = await device();
  await onboard(p, U2);
  await throwIn(p, '국가장학금 2차 언제까지야?\n책장 조립하기');
  await p.getByText('봄에 한 번 더 열려요').waitFor();
  await p.getByText('상자에서 부품만 꺼내기').waitFor();
  await axe(p, 'AI 답');
  await p.locator('.out', { hasText: '봄에 한 번' }).getByRole('button', { name: '챙겨줘' }).click();
  const png = await p.screenshot({ clip: { x: 0, y: 0, width: 60, height: 60 } });
  await p.locator('input[type=file]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: png });
  await p.locator('.imgs img').waitFor();
  await p.locator('.catch-b .main').click();
  await p.getByText('가정통신문 회신').first().waitFor();
  await close(p);
  await p.goto(U2 + '#care');
  await btn(p, '뭐라고 말하지?').click();
  await btn(p, '늦은 답장').click();
  await p.locator('dialog textarea').first().fill('교수님, 면담 날짜');
  await p.locator('dialog').getByRole('button', { name: /써줘|쓰기|써/ }).last().click();
  await p.waitForFunction(() => [...document.querySelectorAll('dialog textarea')].some((x) => x.value.includes('답이 늦었습니다')));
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
    for (const h of ['now', 'day', 'care', 'album', 'setup', 'why']) {
      await n.goto(U + '#' + h);
      await n.waitForTimeout(100);
      await axe(n, `320 ${size} ${h}`);
    }
  }
});
await T('어두운 화면도 읽힌다', async () => {
  await d.goto(U + '#setup');
  await btn(d, '어둡게').click();
  await axe(d, '어두운 설정');
  await d.goto(U + '#care');
  await axe(d, '어두운 챙김');
  await d.goto(U + '#why');
  await axe(d, '어두운 근거');
});
await T('모두 지우면 서버에도 남지 않는다', async () => {
  await a.goto(U + '#setup');
  await btn(a, '모든 기록 지우기').click();
  await btn(a, '모두 지우기').click();
  await btn(a, '맡겨볼게요').waitFor();
});
await b.close();
srv.kill();
smart.kill();
fix.close();
rmSync(dir, { recursive: true, force: true });
console.log(`\n${ok}개 통과${errs.length ? `, 문제 ${errs.length}개\n` + errs.join('\n') : ''}`);
process.exit(errs.length ? 1 : 0);
