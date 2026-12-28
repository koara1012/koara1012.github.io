// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_video（worker.mjs を作る）のあと、tests で node --no-warnings ui_novelmode.mjs
// 統合 第33回（LINE風 第132版）の画面の確かめ：ノベル画面の ⏸ 時止め（裏トークの部屋）。サーバーは worker を同じプロセスで動かす（AI と声は偽物）
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(REPO + '/tests/');
const { chromium } = require('playwright');
const W = (await import(REPO + '/tests/worker.mjs')).default;
const { makeDB } = await import(REPO + '/tests/fake.mjs');
const DB = makeDB();
const store = new Map();
const R2 = {
  async put(k, b) { store.set(k, Buffer.from(typeof b === 'string' ? b : new Uint8Array(b))); },
  async get(k) { const b = store.get(k); return b ? { text: async () => b.toString(), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) } : null; },
  async head(k) { return store.has(k) ? {} : null; },
  async delete(ks) { for (const k of [].concat(ks)) store.delete(k); },
  async list() { return { objects: [...store.keys()].map((key) => ({ key, size: store.get(key).length })), truncated: false }; },
};
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x', BACKUP: R2 };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
let ramN = 0; const CHO = [], REP = [];
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  let out;
  if (sch.includes('wait_user')) out = { lines: [{ speaker: 'アカリ', text: 'ねえ、今日はね、すごく長い話があるんだけど、ちゃんと聞いてくれる？' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['続きの豆知識その' + (++ramN), 'さらに続き'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"hangup"')) out = { messages: ['……うん、雨宿りだね。'], hangup: false, ...(sch.includes('"wake"') ? { wake: '' } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りの話をした。' };
  else if (sch.includes('"choices"')) { const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text; CHO.push(sys); out = { choices: sys.includes('正解はちょうど1つ') ? ['y = 2x + 1', 'y = x + 2', 'y = 2x', 'y = x'] : ['ありがとう', '（そっと手を握る）', 'からかう', '照れる'] }; }
  else { const user = grok ? body.messages.slice(1).map((m) => (typeof m.content === 'string' ? m.content : '')).join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('')).join('\n'); REP.push(user); out = { messages: user.includes('⏱ たった今') ? (user.includes('あくび') ? ['……ふぁ、なんだか眠い'] : ['……あれ？なんだか肩が軽い']) : ['ねえ、今日はね、とても長い話があって、最初から最後まで順番にゆっくり話すから、ちゃんと聞いていてね', 'それでね、続きなんだけど', '最後のひとこと'] }; }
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
const ttsLog = [];
await page.route('https://app.test/**', (r) => { const p = new URL(r.request().url()).pathname; try { r.fulfill({ body: readFileSync(REPO + p), contentType: p.endsWith('.html') ? 'text/html' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); } catch (_) { r.fulfill({ status: 404, body: '' }); } });
await page.route('https://tts.test/**', async (r) => {
  const req = r.request();
  if (req.url().includes('/health')) return r.fulfill({ body: '{"ok":true}' });
  const b = JSON.parse(req.postData() || '{}'); ttsLog.push(b.voice + ':' + b.input);
  await new Promise((res) => setTimeout(res, 150));
  r.fulfill({ body: wav(Math.min(2.5, 0.5 + b.input.length * 0.05)), contentType: 'audio/wav' });
});
await page.route('https://api.test/**', async (r) => {
  const req = r.request();
  const res = await W.fetch(new Request(req.url(), { method: req.method(), headers: { 'X-App-Token': 'pw', 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() }), env, ctx);
  while (waits.length) await waits.shift();
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
});
await page.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl: 'https://tts.test', introOff: true })); });

await page.goto('https://app.test/chat/index.html');
await page.waitForTimeout(1200);
await page.evaluate(async (lineId) => { // ノベル画面のキャラ（立ち絵なし）
  const db = await new Promise((res) => { const r = indexedDB.open('charaNovel', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); });
  const put = (k, v) => new Promise((res) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = res; });
  await put('chars', [{ id: 'n1', name: 'アカリ', lineId, faces: [] }]);
  db.close();
}, a.id);
await wapi('POST', '/send', { charId: a.id + '#ura', text: 'こんばんは' });
await wapi('POST', '/reply', { charId: a.id + '#ura' });
await page.setViewportSize({ width: 667, height: 375 });
await page.goto('https://app.test/chat/novel.html?ura=' + encodeURIComponent(a.id + '#ura') + '&from=line');
await page.waitForFunction(() => typeof ROOM !== 'undefined' && ROOM && ROOM.kind === 'ura', null, { timeout: 15000 });
await page.waitForTimeout(500);
function gulps(k) { // ゴクッ×k（0.12秒の音と0.35秒の静けさ）
  const sr = 16000, on = 0.12, off = 0.35, n = Math.round(sr * (k * (on + off) + 0.2)), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr - 0.1, p = t - Math.floor(t / (on + off)) * (on + off), loud = t >= 0 && p < on && t < k * (on + off); b.writeInt16LE(loud ? Math.round(12000 * Math.sin(i / 3) * Math.sin(Math.PI * p / on)) : Math.round(40 * Math.sin(i)), 44 + i * 2); }
  return b;
}
{ const ab = gulps(3); const h = (await import('node:crypto')).createHash('sha256').update(ab).digest('hex'); const r = await W.fetch(new Request('https://api.test/sfx/add?cat=' + encodeURIComponent('ドア') + '&h=' + h + '&name=door', { method: 'POST', headers: { 'X-App-Token': 'pw' }, body: ab }), env, ctx); ok(r.status === 200, 'sfx added'); }
const msgsOf = async () => (await wapi('GET', '/sync?since=0')).messages.filter((m) => m.charId === a.id + '#ura');
ok(await page.evaluate(() => !$('#mTs').hidden && $('#mTsAsk').hidden), 'buttons (ura room)');
await page.evaluate(() => { S.speed = 300; });
await page.evaluate(() => { window.SEQ = []; const iv = setInterval(() => SEQ.push(state + ':' + [...textEl.textContent].length), 150); setTimeout(() => clearInterval(iv), 6000); send('ねえ、話して'); });
await page.waitForFunction(() => state === 'typing' && [...textEl.textContent].length >= 6, null, { timeout: 15000 });
await page.click('#mTs'); await page.waitForTimeout(400);
const f = await page.evaluate(() => ({ on: TS.on, st: actx ? actx.state : 'none', gray: $('#app').classList.contains('ts'), panel: $('#tsPanel').classList.contains('show'), n: [...textEl.textContent].length, btn: $('#mTs').textContent }));
ok(f.on && f.st !== 'running' && f.gray && f.panel && /動かす/.test(f.btn), 'frozen ' + JSON.stringify(f));
await page.waitForTimeout(1200);
ok(await page.evaluate((n) => [...textEl.textContent].length === n, f.n), 'text stops while frozen');
await page.mouse.click(400, 250); await page.waitForTimeout(200);
ok(await page.evaluate(() => TS.on && state === 'typing'), 'tap does not advance');
await page.screenshot({ path: '/tmp/nv_ts.png' });
await page.fill('#tsAct', 'ドアをそっと開ける'); await page.click('#tsActGo'); await page.waitForTimeout(2500);
ok(await page.evaluate(() => /（🔈ドア・くり返し）/.test($('#tsLog').textContent) && !!TS.lg), 'action -> looping sound');
await page.fill('#tsNote', 'アカリはなんとなく肩が軽い気がして首をかしげる'); await page.click('#tsPrepB');
await page.waitForFunction(() => /用意できました/.test($('#tsSt').textContent), null, { timeout: 15000 });
let ms = await msgsOf(); ms = ms.slice(ms.findIndex((m) => m.text === 'ねえ、話して'));
const cutLine = ms.find((m) => m.text.endsWith('……') && m.text.startsWith('ねえ、今日は'));
ok(cutLine && !ms.some((m) => m.text === 'それでね、続きなんだけど') && ms.some((m) => m.text === '……あれ？なんだか肩が軽い'), 'cut on server + reaction stored ' + JSON.stringify(ms.map((m) => m.text).slice(-4)));
ok(REP.at(-1).includes('⏱ たった今') && REP.at(-1).includes('肩が軽い') && REP.at(-1).includes('この返事は、この反応だけ'), 'reaction rule sent');
{ const sf = await page.evaluate(() => [TS.on, actx ? actx.state : 'none', state, textEl.textContent]); ok(sf[0] && sf[1] !== 'running' && sf[2] === 'typing', 'still frozen while preparing ' + JSON.stringify(sf)); }
// 作り直し
await page.fill('#tsNote', 'アカリはあくびをする'); await page.click('#tsPrepB');
await page.waitForFunction(() => /用意できました/.test($('#tsSt').textContent) && TS.prep && TS.prep.done && TS.prep.note.includes('あくび'), null, { timeout: 15000 });
ms = await msgsOf(); ms = ms.slice(ms.findIndex((m) => m.text === 'ねえ、話して'));
ok(!ms.some((m) => m.text === '……あれ？なんだか肩が軽い') && ms.some((m) => m.text === '……ふぁ、なんだか眠い'), 'redo replaces reaction');
await page.click('#tsGoB'); await page.waitForTimeout(1500);
const r = await page.evaluate(() => ({ on: TS.on, gray: $('#app').classList.contains('ts'), text: textEl.textContent, notes: ROOM.tsNotes, ask: !$('#mTsAsk').hidden, lg: !!TS.lg, st: actx ? actx.state : 'running' }));
await page.evaluate(() => { S.speed = 40; });
ok(!r.on && !r.gray && /ふぁ/.test(r.text) && r.notes.length === 1 && r.ask && !r.lg && r.st === 'running', 'resumed with prepared reaction ' + JSON.stringify(r));
const hist = await page.evaluate(() => HIST.slice(-3).map((h) => h.role === 'chars' ? h.lines.map((l) => l.text).join('|') : h.text));
ok(hist.some((x) => /^ねえ、今日は.*……$/.test(x)) && !hist.some((x) => x.includes('それでね')), 'local mirror cut ' + JSON.stringify(hist));
// 第34回：反応の次の返事で疑問に思う
ok(await page.evaluate(() => ROOM.tsJust === 'アカリはあくびをする'), 'tsJust set');
await page.waitForFunction(() => state === 'idle', null, { timeout: 25000 }).catch(() => {});
await page.evaluate(() => send('いまのは？')); await page.waitForTimeout(2500);
ok(REP.at(-1).includes('ついさっきのこと') && REP.at(-1).includes('この返事で') && await page.evaluate(() => !ROOM.tsJust), 'next turn wonders, then cleared');
// 蒸し返す
await page.click('#mTsAsk'); await page.waitForTimeout(300);
ok(await page.evaluate(() => ROOM.tsAsk === true && /ON/.test($('#mTsAsk').textContent)), 'revisit on');
await page.waitForFunction(() => state === 'idle', null, { timeout: 15000 }).catch(() => {});
await page.evaluate(() => send('どうしたの？')); await page.waitForTimeout(2500);
ok(REP.at(-1).includes('ふしぎなことがあった') && REP.at(-1).includes('あくびをする'), 'revisit rule sent');
await page.click('#mTsAsk'); await page.waitForTimeout(300);
await page.waitForFunction(() => state === 'idle', null, { timeout: 25000 }).catch(() => {});
await page.evaluate(() => { S.speed = 300; send('ねえ'); });
await page.waitForFunction(() => state === 'typing' && [...textEl.textContent].length >= 4, null, { timeout: 15000 });
ok(!REP.at(-1).includes('ふしぎなことがあった'), 'revisit off');
// 欄が空：続きを話す
await page.click('#mTs'); await page.waitForTimeout(600);
const n0 = await page.evaluate(() => [...textEl.textContent].length);
await page.click('#tsGoB'); await page.waitForTimeout(1500);
ok(await page.evaluate((n) => !TS.on && [...textEl.textContent].length > n && /^ねえ、今日は/.test(textEl.textContent), n0), 'empty note: continues');
await page.screenshot({ path: '/tmp/nv_ts_after.png' });
const loc = await page.evaluate(() => { const ms = ROOM.members.map(charById).filter(Boolean); TS.noteNow = 'テスト反応'; const a1 = systemPrompt(ms); TS.noteNow = ''; const R = ROOM; ROOM = { ...R, kind: 'ref', ai: 'grok', tsAsk: true, tsNotes: ['前の反応'] }; const a2 = systemPrompt(ms); const av = tsAvail(); ROOM = { ...ROOM, ai: 'gemini' }; const av2 = tsAvail(); ROOM = R; return { a1: a1.includes('⏱ たった今') && a1.includes('テスト反応'), a2: a2.includes('ふしぎなことがあった') && a2.includes('前の反応'), av, av2 }; });
ok(loc.a1 && loc.a2 && loc.av && !loc.av2, 'grok room prompt + availability ' + JSON.stringify(loc));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
