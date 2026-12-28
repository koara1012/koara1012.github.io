// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_video（worker.mjs を作る）のあと、tests で node --no-warnings ui_timetable.mjs
// 第159版（統合 第41回）の画面の確かめ：ノベル画面の 🕒 タイムテーブルモード。サーバーは worker を同じプロセスで動かす（AI と声は偽物）
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(REPO + '/tests/');
const { chromium } = require('playwright');
const W = (await import(REPO + '/tests/worker.mjs')).default;
const { makeDB } = await import(REPO + '/tests/fake.mjs');
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
let ramN = 0; const CHO = [], REP = [], TTQ = [], TTU = [];
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  let out;
  if (sch.includes('"sleep"')) { const user = grok ? body.messages.slice(1).map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('')).join('\n'); TTU.push(user); out = TTQ.length ? TTQ.shift() : { start: '', style: '', slots: [], next: false, sleep: false, bg: '' }; return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] })); }
  if (sch.includes('wait_user')) out = { lines: [{ speaker: 'アカリ', text: 'ねえ、今日はね、すごく長い話があるんだけど、ちゃんと聞いてくれる？' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['続きの豆知識その' + (++ramN), 'さらに続き'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"hangup"')) out = { messages: ['……うん、雨宿りだね。'], hangup: false, ...(sch.includes('"wake"') ? { wake: '' } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りの話をした。' };
  else if (sch.includes('"choices"')) { const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text; CHO.push(sys); out = { choices: sys.includes('正解はちょうど1つ') ? ['y = 2x + 1', 'y = x + 2', 'y = 2x', 'y = x'] : ['ありがとう', '（そっと手を握る）', 'からかう', '照れる'] }; }
  else { const user = grok ? body.messages.slice(1).map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('')).join('\n'); REP.push(user); out = { messages: ['……はい'] }; }
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
const wapi = async (m, p, b) => { const r = await W.fetch(new Request('https://api.test' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); while (waits.length) await waits.shift(); return r.json(); };
await wapi('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await wapi('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表', voice: 'akari' } })).char;
const u = (await wapi('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
const t = (await wapi('POST', '/char', { char: { name: 'トリビア', prompt: '豆知識', uraOnly: true, voice: 'tri' } })).char;
const g = (await wapi('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id, t.id] } })).group;
await wapi('POST', '/send', { charId: a.id, text: 'やあ' });

function wav(sec) { // 無音に近い小さな音の WAV
  const sr = 8000, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(200 * Math.sin(i / 5)), 44 + i * 2);
  return b;
}
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 375, height: 667 } });
page.on('dialog', (d) => d.accept());
page.on('pageerror', (e) => { fails++; console.log('PAGE ERROR', e.message); });
await page.route('https://app.test/**', (r) => { const p = new URL(r.request().url()).pathname; try { r.fulfill({ body: readFileSync(REPO + p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); } catch (_) { r.fulfill({ status: 404, body: '' }); } });
await page.route('https://tts.test/**', (r) => r.fulfill({ status: 500, body: '' }));
await page.route('https://api.test/**', async (r) => {
  const req = r.request();
  const res = await W.fetch(new Request(req.url(), { method: req.method(), headers: { 'X-App-Token': 'pw', 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() }), env, ctx);
  while (waits.length) await waits.shift();
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
});
await page.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ introOff: true })); });
await wapi('POST', '/story', { story: { title: '雨の日', situation: '駅で雨宿りしている', userRole: '転校生', events: ['傘を貸す'] } });
await page.goto('https://app.test/chat/index.html');
await page.waitForTimeout(1000);
await page.evaluate(async (lineId) => {
  const db = await new Promise((res) => { const r = indexedDB.open('charaNovel', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); });
  const put = (k, v) => new Promise((res) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; });
  const png = async (c) => { const cv = document.createElement('canvas'); cv.width = 16; cv.height = 9; const x = cv.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 16, 9); const b = await new Promise((r) => cv.toBlob(r)); return { name: c + '.png', type: 'image/png', buf: await b.arrayBuffer() }; };
  await put('img:s1', await png('#246')); await put('img:s2', await png('#642')); await put('img:s3', await png('#264'));
  await put('global', { shelf: [{ id: 's1', name: '駅前' }, { id: 's2', name: '学校' }, { id: 's3', name: '朝の部屋' }] });
  await put('chars', [{ id: 'n1', name: 'アカリ', lineId, faces: [] }]);
  db.close();
}, a.id);
await page.setViewportSize({ width: 667, height: 375 });
await page.goto('https://app.test/chat/novel.html?ura=' + encodeURIComponent(a.id + '#ura') + '&from=line');
await page.waitForFunction(() => typeof ROOM !== 'undefined' && ROOM && ROOM.kind === 'ura', null, { timeout: 15000 });
await page.waitForTimeout(600);
const skip = async () => { await page.waitForFunction(() => $('#intro').classList.contains('show'), null, { timeout: 10000 }).catch(() => {}); await page.waitForTimeout(700); await page.evaluate(() => { if (introSkip) introSkip(); }); await page.waitForTimeout(400); };
const idle = () => page.waitForFunction(() => state === 'idle' || state === 'pageDone', null, { timeout: 15000 }).catch(() => {});
const toEnd = async () => { await idle(); await page.evaluate(() => { jumpEnd(); }); await page.waitForTimeout(150); };
ok(await page.evaluate(() => !$('#mTt').hidden && $('#mTtNext').hidden && $('#mTtEnd').hidden && /タイムテーブル/.test($('#mTt').textContent)), 'button shown');
ok(await page.evaluate(() => $('#shelfSet').querySelectorAll('[data-shname]').length === 3), 'shelf listed in 素材');
// ①始める（裏：ストーリーを選ぶ）
await page.click('#mTt'); await page.waitForTimeout(500); await page.screenshot({ path: '/tmp/tt_panel.png' });
ok(await page.evaluate(() => $('#ttPanel').classList.contains('show') && $('#ttStory').options.length === 2 && /裏の部屋/.test($('#ttPanel').textContent) && /一緒に考える/.test($('#ttPanel').textContent)), 'panel: story list, ura style = 一緒に考える by default');
await page.selectOption('#ttStory', { label: '雨の日' });
TTQ.push({ start: '', style: '', slots: [{ start: '6:00', end: '6:40', name: '雨宿り' }, { start: '6:40', end: '7:30', name: '登校' }], next: false, sleep: false, bg: '駅前' });
TTQ.push({ start: '', style: '', slots: [{ start: '7:00', end: '7:40', name: '雨宿り' }, { start: '7:40', end: '8:30', name: '登校' }], next: true, sleep: false, bg: '学校' });
const r0 = REP.length;
await page.click('#ttGoB');
await skip();
ok(await page.evaluate(() => ROOM.tt.on && ROOM.tt.day === 1 && ROOM.tt.cur === 420 && ROOM.tt.story.title === '雨の日'), 'starts Day 1 at 7:00 (no clue → 7:00, plan shifted)');
ok(await page.evaluate(() => ROOM.tt.bg === 's1' && /url/.test($('#bg').style.backgroundImage)), 'background from the shelf (駅前)');
ok(TTU[0].includes('呼び出し：はじめ') && TTU[0].includes('駅で雨宿り') && TTU[0].includes('駅前、学校、朝の部屋') && TTU[0].includes('together') && TTU[0].includes('（まだ会話はない）'), 'init: story + shelf + style; ura does not send old talk');
await idle();
ok(REP.length > r0 && REP.at(-1).includes('タイムテーブル') && REP.at(-1).includes('雨宿り') && REP.at(-1).includes('一日が始まった') && REP.at(-1).includes('駅で雨宿りしている'), 'first reply: scene start + story in the note');
await page.waitForFunction(() => ROOM.tt.pend, null, { timeout: 8000 }).catch(() => {});
ok(await page.evaluate(() => !!ROOM.tt.pend && $('#mTtNext').classList.contains('on') && /Day 1/.test($('#mTt').textContent)), 'step after reply → next pending');
ok(TTU.at(-1).includes('←今のパート') && TTU.at(-1).includes('ふだん'), 'step sends the current part');
await page.screenshot({ path: '/tmp/tt_modes.png' });
// ②タップ → 次の場面（時間割の演出 → 背景 → 着いた様子から話す）
await toEnd();
const r1 = REP.length;
await page.mouse.click(300, 200);
await page.waitForFunction(() => $('#intro').classList.contains('show'), null, { timeout: 5000 }).catch(() => {});
ok(await page.evaluate(() => $('#inB').classList.contains('on') && !$('#inA').classList.contains('on') && [...document.querySelectorAll('.inSl.pk')].map((e) => e.textContent).join() === '登校'), 'transition: timetable only, only the next part pink');
await page.waitForTimeout(1200);
ok(await page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join('') === '700'), 'holds ~1s at the current time');
TTQ.push({ start: '', style: '', slots: [{ start: '7:00', end: '7:40', name: '雨宿り' }, { start: '7:40', end: '8:30', name: '登校' }], next: false, sleep: true, bg: '' });
await page.waitForFunction(() => !$('#intro').classList.contains('show'), null, { timeout: 9000 }).catch(() => {});
ok(await page.evaluate(() => ROOM.tt.cur === 460 && ROOM.tt.bg === 's2'), 'moved to 登校, background 学校');
await idle();
ok(REP.length > r1 && REP.at(-1).includes('「登校」の場面に移った') && REP.at(-1).includes('前の場面「雨宿り」'), 'arrival reply');
// ③寝る → Day 2
await page.waitForFunction(() => ROOM.tt.pend && ROOM.tt.pend.sleep, null, { timeout: 8000 }).catch(() => {});
TTQ.push({ start: '7:30', style: '', slots: [{ start: '7:30', end: '8:00', name: '朝ごはん' }], next: false, sleep: false, bg: '朝の部屋' });
TTQ.push({ start: '', style: '', slots: [{ start: '7:30', end: '8:00', name: '朝ごはん' }], next: false, sleep: false, bg: '' });
await toEnd();
await page.mouse.click(300, 200);
await page.waitForFunction(() => $('#intro').classList.contains('show') && $('#inA').classList.contains('on'), null, { timeout: 8000 }).catch(() => {});
ok(await page.evaluate(() => /02/.test(document.querySelectorAll('#inArc .inDay')[3].textContent) && /01/.test(document.querySelectorAll('#inArc .inDay')[2].textContent) && document.querySelectorAll('#inArc .inDay')[1].style.display === 'none'), 'Day roll: Day 01 → 02 (nothing before Day 1)');
await skip();
ok(await page.evaluate(() => ROOM.tt.day === 2 && ROOM.tt.cur === 450 && ROOM.tt.bg === 's3' && ROOM.tt.slots.length === 1), 'Day 2 starts at 7:30 朝ごはん');
ok(TTU.some((u) => u.includes('呼び出し：次の日')), 'asked for the next day');
await idle();
ok(REP.at(-1).includes('新しい日（Day 2）'), 'morning reply');
// ④［⏭ 次へ］：係に次のパートを作ってもらって進む
await page.waitForTimeout(600);
TTQ.push({ start: '', style: '', slots: [{ start: '7:30', end: '8:00', name: '朝ごはん' }, { start: '8:00', end: '9:00', name: '散歩' }], next: true, sleep: false, bg: '' });
TTQ.push({ start: '', style: '', slots: [{ start: '7:30', end: '8:00', name: '朝ごはん' }, { start: '8:00', end: '9:00', name: '散歩' }], next: false, sleep: false, bg: '' });
await toEnd();
await page.click('#mTtNext');
await skip();
ok(await page.evaluate(() => ROOM.tt.cur === 480 && (ROOM.tt.slots.find((s) => s.a === 480) || {}).name === '散歩'), 'next button: new part made and moved');
ok(TTU.some((u) => u.includes('呼び出し：次へ')), 'force mode sent');
await idle();
// ⑤時間割を見る・続きから・終わる
await page.click('#mTt'); await page.waitForTimeout(800);
ok(await page.evaluate(() => $('#intro').classList.contains('show') && [...document.querySelectorAll('.inSl.pk')].map((e) => e.textContent).join() === '散歩'), 'view timetable');
await page.evaluate(() => { if (introSkip) introSkip(); }); await page.waitForTimeout(400);
await page.reload(); await page.waitForFunction(() => typeof ROOM !== 'undefined' && ROOM && ROOM.kind === 'ura', null, { timeout: 15000 }); await page.waitForTimeout(500);
ok(await page.evaluate(() => ROOM.tt.on && ROOM.tt.day === 2 && ROOM.tt.cur === 480 && /Day 2/.test($('#mTt').textContent)), 'resumes after reopening');
await page.click('#mTtEnd'); await page.waitForTimeout(400);
ok(await page.evaluate(() => !ROOM.tt.on && $('#mTtNext').hidden && /タイムテーブル/.test($('#mTt').textContent)), 'end');
const rn = REP.length;
await page.evaluate(() => send('ねえ')); await idle();
ok(REP.length > rn && !REP.at(-1).includes('🕒 タイムテーブル'), 'after end, no note');
// ⑥キャラ設定の欄
ok(await page.evaluate(() => { renderCharEditor(CHARS[0]); return !!$('#ceTt') && $('#ceTt').value === 'auto' && $('#ceTtU').value === 'together'; }), 'char settings: 表=おまかせ, 裏=一緒に考える (defaults)');
// ⑦中身の計算（表：手がかりなし → 今の時刻へずらす・手がかりあり・重なり・4:00より前は次の日）
const calc = await page.evaluate(() => {
  const t1 = { slots: [], cur: null }; ttStartAt(t1, { start: '', slots: [{ start: '10:00', end: '10:30', name: '待ち合わせ' }, { start: '10:30', end: '12:00', name: '水族館' }], bg: '' }, 900);
  const t2 = { slots: [], cur: null }; ttStartAt(t2, { start: '11:00', slots: [{ start: '10:00', end: '10:30', name: 'A' }, { start: '10:30', end: '12:00', name: 'B' }], bg: '' }, 900);
  const t3 = { slots: [], cur: null }; ttSetSlots(t3, [{ start: '23:00', end: '1:00', name: '夜ふかし' }, { start: '0:30', end: '2:00', name: '重なり' }, { start: '2:00', end: '3:00', name: '寝る前' }]);
  return { a: [t1.cur, t1.slots.map((x) => x.a + '-' + x.b).join()], b: [t2.cur, ttCur(t2).name], c: t3.slots.map((x) => x.name + ':' + x.a + '-' + x.b).join() };
});
ok(calc.a[0] === 900 && calc.a[1] === '900-930,930-1020', '表: no time clue → plan starts now (15:00)');
ok(calc.b[0] === 630 && calc.b[1] === 'B', 'clue 11:00 → inside B');
ok(calc.c === '夜ふかし:1380-1470,重なり:1470-1560,寝る前:1560-1620', 'after midnight = next day (24:00+), overlaps trimmed');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
