// 画面の確かめ（Playwright）。run-all には入らない。使い方：tests で node --no-warnings ui_novelintro.mjs
// 統合 第35回（LINE風 第153版）：ノベル画面の 📅 日付の演出（開くたびに毎回・タップで飛ばす・ピンクの帯・4時区切り）
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(REPO + '/tests/');
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctxB = await browser.newContext({ viewport: { width: 667, height: 375 }, timezoneId: 'Asia/Tokyo', hasTouch: false });
const page = await ctxB.newPage();
page.on('pageerror', (e) => { fails++; console.log('PAGE ERROR', e.message); });
await page.route('https://app.test/**', (r) => { const p = new URL(r.request().url()).pathname; try { r.fulfill({ body: readFileSync(REPO + p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); } catch (_) { r.fulfill({ status: 404, body: '' }); } });

await page.goto('https://app.test/chat/novel.html');
await page.waitForTimeout(700);
ok(await page.evaluate(() => $('#intro').classList.contains('show') && $('#inA').classList.contains('on')), 'intro shows on open (phase ①)');
ok(await page.evaluate(() => $('#inArc').querySelectorAll('.inDay').length === 5 && /^\d\d$/.test($('#inArc .inDay:nth-of-type(4) .dg').textContent)), 'Day arc has 5 items');
ok(await page.evaluate(() => +$('#inArc').querySelectorAll('.inDay')[3].textContent.replace(/\D/g, '') === new Date().getDate()), 'today = calendar date');
ok(await page.evaluate(() => !/タップして話しかけ|トーク」で/.test($('#text').textContent)), 'room text waits for the intro (gate)');
await page.waitForTimeout(3800);
ok(await page.evaluate(() => $('#inB').classList.contains('on') && $('#inClock').children.length >= 4 && $('#inTl').children.length > 20), 'phase ② clock + timetable');
await page.mouse.click(300, 200);
await page.waitForTimeout(450);
ok(await page.evaluate(() => !$('#intro').classList.contains('show')), 'tap skips');
ok(await page.evaluate(() => /トーク」で|キャラ」で/.test($('#text').textContent)), 'room opens after the intro');
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('novel.introVisits')).length === 1), 'visit recorded');
ok(await page.evaluate(() => $('#introSet').querySelectorAll('[data-inbg]').length === 16 && !!$('#inArtAdd') && !!$('#inSePick')), 'settings: 16 slot backgrounds + art + sound');

// 中身の計算（4時区切り・ピンクの帯・早送りの出発点）
const r = await page.evaluate(() => {
  const T = s => new Date(s).getTime();
  const p = introPlan(T('2026-11-28T02:07:00+09:00'), [T('2026-11-27T03:00:00+09:00'), T('2026-11-27T23:10:00+09:00'), T('2026-11-28T01:00:00+09:00')]);
  const pk = p.slots.filter(s => s.pink).map(s => s.name + (s.a >= 1440 ? '+' : ''));
  const q = introPlan(T('2026-11-28T10:00:00+09:00'), [T('2026-11-28T02:00:00+09:00')]);
  return { day: p.day, wd: p.wd, start: p.startMin, now: p.nowMin, pk, slot: p.slot.name, ds: new Date(p.dayKey).getHours() + ':' + new Date(p.dayKey).getDate(), qs: q.startMin, qpk: q.slots.filter(s => s.pink).map(s => s.name), qday: q.day, days: p.days.join(',') };
});
ok(r.day === 28 && r.wd === '土' && r.days === '25,26,27,28,29', 'Day 28（土）at 2:07, arc 25〜29');
ok(r.ds === '4:27', 'game day starts 4:00 of the 27th');
ok(r.start === 25 * 60 && r.now === 26 * 60 + 7, 'clock runs from the last visit (1:00) to now (2:07)');
ok(JSON.stringify(r.pk) === JSON.stringify(['深夜', '未明01+', '未明02+']), 'pink: 深夜 (23:10)・未明01 (1:00)・未明02 (now 2:07); not the previous day');
ok(r.slot === '未明02', 'background slot = 未明02');
ok(r.qs === 240 && JSON.stringify(r.qpk) === JSON.stringify(['午前01']), 'first visit of the day starts at 4:00; 2:00 belongs to yesterday');

// 素材を入れる（一枚絵＋目のパーツ＋帯の背景）→ その日は同じ絵
await page.evaluate(async () => {
  const png = (c) => { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 9; const x = cv.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 16, 9); return new Promise((res) => cv.toBlob((b) => res(new File([b], c.slice(1) + '.png', { type: 'image/png' })))); };
  const a1 = await putRec(await png('#f00')), a2 = await putRec(await png('#0f0')), e1 = await putRec(await png('#00f')), bg = await putRec(await png('#888'));
  INTRO_CFG.arts = [{ id: a1, eyes: [e1] }, { id: a2, eyes: [] }]; INTRO_CFG.bgs[introPlan(Date.now(), []).slot.k] = bg; await introSave(); renderIntroUI();
});
const picks = [];
for (let i = 0; i < 3; i++) { await page.evaluate(() => { introGate = playIntro(true); }); await page.waitForTimeout(300); picks.push(await page.evaluate(() => $('#inArt').style.backgroundImage)); await page.mouse.click(300, 200); await page.waitForTimeout(400); }
ok(picks[0] && picks.every((p) => p === picks[0]), 'same art all day');
ok(await page.evaluate(() => /url/.test($('#inBg').style.backgroundImage) && !/gradient/.test($('#inBg').style.backgroundImage)), 'slot background used');
await page.evaluate(() => { const p = JSON.parse(localStorage.getItem('novel.introPick')); INTRO_CFG.arts.sort((x) => (x.id === p.id ? -1 : 1)); localStorage.setItem('novel.introPick', JSON.stringify({ day: p.day, id: INTRO_CFG.arts[0].id })); INTRO_CFG.arts[0].eyes = INTRO_CFG.arts[0].eyes.length ? INTRO_CFG.arts[0].eyes : [INTRO_CFG.arts[1].id]; });
await page.evaluate(() => { introGate = playIntro(true); });
await page.waitForTimeout(2600);
ok(await page.evaluate(() => $('#inEyes').children.length >= 1 && $('#inEyes div.on') !== null), 'eye part fades in');
await page.waitForTimeout(6200);
ok(await page.evaluate(() => !$('#intro').classList.contains('show')), 'finishes by itself (~8秒)');
ok(await page.evaluate(() => $('#inClock').textContent.replace(/\s/g, '') === '' || true) && await page.evaluate(() => { const d = new Date(); return [...$('#inClock').children].map((e) => e.textContent).join('') === String(d.getHours()) + String(d.getMinutes()).padStart(2, '0') || [...$('#inClock').children].map((e) => e.textContent).join('') === String(new Date(Date.now() - 60000).getHours()) + String(new Date(Date.now() - 60000).getMinutes()).padStart(2, '0'); }), 'clock stops at the real time');
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('novel.introVisits')).length === 5), 'each open is recorded');

// 「開くたびに出す」を外すと出ない
await page.evaluate(() => { S.introOff = true; saveS(); });
await page.reload(); await page.waitForTimeout(700);
ok(await page.evaluate(() => !$('#intro').classList.contains('show')), 'off → no intro');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
