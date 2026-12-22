// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_sfx（worker.mjs を作る）のあと、tests で node --no-warnings ui_timestop.mjs
// 第121版：🎧 グループ通話の立体音響（席・動く）（素材を入れる・切り分け・通話で合図どおり鳴らす・毎回ちがう鳴らし方）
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
let ramN = 0; const SYS = [];
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  SYS.push(grok ? body.messages[0].content : body.systemInstruction.parts[0].text);
  let out;
  if (sch.includes('wait_user') && SYS.at(-1).includes('⏱ たった今')) out = { lines: [{ speaker: 'アカリ', text: SYS.at(-1).includes('あくび') ? '……ふぁ、なんだか眠い' : '……あれ？なんだか肩が軽い' }], wait_user: true, story_event: false };
  else if (sch.includes('wait_user')) out = { ...(sch.includes('story_event') ? { story_event: true } : {}), lines: [{ speaker: 'アカリ', text: 'ねえ、聞いてください。今日はね、とても長い話があって、最初から最後まで順番に話しますね' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['続きの豆知識その' + (++ramN), 'さらに続き'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"hangup"')) out = { messages: ['……うん、雨宿りだね。'], hangup: false, ...(sch.includes('"wake"') ? { wake: '' } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りの話をした。' };
  else out = { messages: ['うん'] };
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
  const res = await W.fetch(new Request(req.url(), { method: req.method(), headers: { 'X-App-Token': 'pw', 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer() }), env, ctx);
  while (waits.length) await waits.shift();
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
});
await page.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl: 'https://tts.test' })); });

await page.goto('https://app.test/chat/index.html');
await page.waitForTimeout(1200);




const TTS = [];
page.on('request', (rq) => { if (rq.url().includes('/v1/audio/speech')) { try { TTS.push(JSON.parse(rq.postData() || '{}')); } catch (_) {} } });
function gulps(k) { // ゴクッ×k（0.12秒の音と0.35秒の静けさ）
  const sr = 16000, on = 0.12, off = 0.35, n = Math.round(sr * (k * (on + off) + 0.2)), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr - 0.1, p = t - Math.floor(t / (on + off)) * (on + off), loud = t >= 0 && p < on && t < k * (on + off); b.writeInt16LE(loud ? Math.round(12000 * Math.sin(i / 3) * Math.sin(Math.PI * p / on)) : Math.round(40 * Math.sin(i)), 44 + i * 2); }
  return b;
}
const SAYS = []; page.on('request', (rq) => { if (/\/gcall\/say|\/call\/say/.test(rq.url())) SAYS.push(rq.postData() || ''); });
await page.evaluate(async (b64) => { const ab = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer; const h = [...new Uint8Array(await crypto.subtle.digest('SHA-256', ab))].map((x) => x.toString(16).padStart(2, '0')).join(''); await fetch(S.cfg.url.replace(/\/+$/, '') + '/sfx/add?cat=' + encodeURIComponent('ドア') + '&h=' + h + '&name=door', { method: 'POST', headers: { 'X-App-Token': S.cfg.token }, body: ab }); SFX.list = null; await sfxLoad(); }, gulps(3).toString('base64'));
await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.evaluate((id) => startGroupCall(S.groups.find((x) => x.id === id), true, undefined, undefined, true), g.id);
await page.waitForFunction(() => CALL.cur && CALL.screenMode === 'active', null, { timeout: 30000 }); await page.waitForTimeout(800);
ok(await page.evaluate(() => !$('cvTsBtn').hidden && /時止め/.test($('cvTsBtn').textContent)), 'button (ura)');
await page.evaluate(async () => { const d = await api('POST', '/gcall/say', { id: CALL.cur.id, text: 'はなして' }); gcPlay(d.lines, false); });
await page.waitForFunction(() => CALL.cur.speaking && voiceSrc, null, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(400);
await page.$eval('#cvTsBtn', (e) => e.click()); await page.waitForTimeout(500);
const f = await page.evaluate(() => ({ on: TS.on, st: actx.state, gray: $('callView').classList.contains('ts'), lbl: !$('cvTsLbl').hidden, btn: $('cvTsBtn').textContent, n: $('cvSub').children.length }));
ok(f.on && f.st === 'suspended' && f.gray && f.lbl && /動かす/.test(f.btn), 'frozen ' + JSON.stringify(f));
await page.waitForTimeout(3000);
const n2 = await page.evaluate(() => $('cvSub').children.length);
ok(n2 === f.n, 'no one talks while frozen ' + f.n + '→' + n2);
await page.evaluate(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))); await page.waitForTimeout(300);
ok(await page.evaluate(() => actx.state === 'suspended'), 'tap does not resume');
const s0 = SAYS.length;
await page.evaluate(() => sayInCall('ドアをそっと開ける')); await page.waitForTimeout(2500);
const sub = await page.evaluate(() => $('cvSub').textContent);
ok(/ドアをそっと開ける/.test(sub) && /（🔈ドア・くり返し）/.test(sub) && SAYS.length === s0, 'action -> sound only, nothing sent ' + (SAYS.length - s0));
ok(await page.evaluate(() => TS.ctx && TS.ctx.state === 'running'), 'separate sound context');
const lp = await page.evaluate(async () => { window.TSN = 0; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function () { if (this.context === TS.ctx) TSN++; return o.apply(this, arguments); }; const a = TSN; await sleep(4000); const b = TSN; return { grew: b - a, lg: !!TS.lg }; });
ok(lp.grew >= 2 && lp.lg, 'loops until next ' + JSON.stringify(lp));
const nx = await page.evaluate(async () => { const t0 = TS.loopTok; sayInCall('ドアを閉める'); await sleep(2500); return { tok: TS.loopTok > t0, lg: !!TS.lg }; });
ok(nx.tok && nx.lg, 'next text restarts loop ' + JSON.stringify(nx));
ok(await page.evaluate(() => !$('cvTsNoteBox').hidden), 'note box shown');
const sc = await page.evaluate(async () => { const v = $('callView'); const can = v.scrollHeight > v.clientHeight && getComputedStyle(v).overflowY === 'auto'; v.scrollTop = v.scrollHeight; await sleep(200); const end = $('cvEnd') || [...v.querySelectorAll('button')].pop(); const r = end.getBoundingClientRect(); const ok2 = r.bottom <= innerHeight + 1; v.scrollTop = 0; await sleep(100); const top = $('cvTsNoteBox').getBoundingClientRect().top >= 0; return { can, ok2, top, sh: v.scrollHeight, ch: v.clientHeight }; });
ok(sc.can && sc.ok2 && sc.top, 'scrolls while frozen ' + JSON.stringify(sc));
await page.evaluate(() => { $('callView').scrollTop = $('callView').scrollHeight; }); await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/timestop_bottom.png' }); await page.evaluate(() => { $('callView').scrollTop = 0; });
await page.fill('#cvTsNote', 'アカリはなんとなく肩が軽い気がして首をかしげる'); await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/timestop_note.png' });
await page.$eval('#cvTsPrep', (e) => e.click());
await page.waitForFunction(() => /用意できました/.test($('cvTsSt').textContent), null, { timeout: 15000 });
ok(SAYS.some((x) => x.includes('tsNote') && x.includes('肩が軽い') && /"heard":\d/.test(x)), 'prepared during freeze with heard');
ok(await page.evaluate(() => actx.state === 'suspended' && TS.on), 'still frozen while preparing');
await page.fill('#cvTsNote', 'アカリはあくびをする'); await page.$eval('#cvTsPrep', (e) => e.click());
await page.waitForFunction(() => /用意できました/.test($('cvTsSt').textContent) && TS.prep && TS.prep.note.includes('あくび') && TS.prep.done, null, { timeout: 15000 });
ok(SAYS.some((x) => x.includes('あくび') && x.includes('"heard":0')), 'redo sends heard 0');
const nBefore = await page.evaluate(() => $('cvSub').children.length);
await page.$eval('#cvTsBtn', (e) => e.click()); await page.waitForTimeout(1500);
const sub2 = await page.evaluate(() => $('cvSub').textContent);
ok(/ふぁ、なんだか眠い/.test(sub2) && !/肩が軽い/.test(sub2), 'prepared reaction plays right away');
const after = await page.evaluate(async () => { const a = TSN; await sleep(2500); return { n: TSN - a, lg: !!TS.lg }; });
ok(after.n === 0 && !after.lg, 'loop stops on resume ' + JSON.stringify(after));
const cont = await page.evaluate(async () => { const d = await api('POST', '/gcall/say', { id: CALL.cur.id, text: 'もう一回' }); gcPlay(d.lines, false); await sleep(900); tsOn(); await sleep(800); const n = $('cvSub').children.length; tsOff(); await sleep(4000); return { n, m: $('cvSub').children.length, sent: false }; });
ok(cont.m > cont.n, 'empty note: continues talking ' + JSON.stringify(cont));
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/timestop.png' });
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
