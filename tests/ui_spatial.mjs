// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_sfx（worker.mjs を作る）のあと、tests で node --no-warnings ui_spatial.mjs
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
  if (sch.includes('wait_user')) out = { ...(sch.includes('story_event') ? { story_event: true } : {}), lines: [{ speaker: 'アカリ', text: '《位置：後ろ》……ここですよ' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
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
await page.evaluate(() => store.set('spatial.on', true));
await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.evaluate((id) => startGroupCall(S.groups.find((x) => x.id === id), true, undefined, undefined, true), g.id);
await page.waitForFunction(() => CALL.cur && CALL.screenMode === 'active', null, { timeout: 30000 }); await page.waitForTimeout(1500);
ok(await page.evaluate(() => !$('cvSpBtn').hidden && /ON/.test($('cvSpBtn').textContent)), 'button');
await page.evaluate(async () => { const cur = CALL.cur; const d = await api('POST', '/gcall/say', { id: cur.id, text: 'どこ？' }); gcPlay(d.lines, false); });
await page.waitForTimeout(3500);
ok(SYS.some((x) => x.includes('🎧 立ち位置')), 'server rule');
const st = await page.evaluate(() => { const ids = vIds(CALL.cur).map(baseId), k = ids[0], n = SP.n[k], o = SP.n[ids[1]]; return { a: SP.pos[k] && SP.pos[k].a, z: n && n.p.positionZ.value, nodes: Object.keys(SP.n).length, o: o && SP.pos[ids[1]].a, sub: $('cvSub').textContent }; });
ok(Math.abs(Math.abs(st.a) - 180) < 1 && st.z > 0.5, 'moved behind ' + JSON.stringify(st));
ok(/（🎧後ろへ）/.test(st.sub), 'subtitle');
await page.evaluate(() => spSheet()); await page.waitForTimeout(300);
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/spatial_sheet.png' });
const k1 = await page.evaluate(() => { spIn(vIds(CALL.cur)[1]); return baseId(vIds(CALL.cur)[1]); });
await page.selectOption(`[data-spseat="${k1}"]`, '右後ろ'); await page.selectOption(`[data-spdist="${k1}"]`, '耳元'); await page.waitForTimeout(2000);
const s2 = await page.evaluate((k) => ({ sv: spSeats(CALL.cur.group)[k], pos: SP.pos[k], x: SP.n[k] && SP.n[k].p.positionX.value, f: SP.n[k] && SP.n[k].f.frequency.value }), k1);
ok(s2.sv.seat === '右後ろ' && s2.sv.dist === '耳元' && Math.abs(s2.pos.a - 140) < 1 && s2.pos.d < 0.5 && s2.x > 0 && s2.f < 12000, 'seat change ' + JSON.stringify(s2));
const knee = await page.evaluate(async () => { const id = vIds(CALL.cur)[2], k = baseId(id); spIn(id); spMoveIn('《位置：膝枕》……膝、借りますね', id); await sleep(1900); const n = SP.n[k]; const r = { y: n.p.positionY.value, z: n.p.positionZ.value, e: SP.pos[k].e }; spMoveIn('《位置：右の肩》', id); await sleep(1900); r.sx = n.p.positionX.value; r.sy = n.p.positionY.value; spMoveIn('《位置：元の席》', id); await sleep(1900); r.hy = n.p.positionY.value; return r; });
ok(knee.y < -0.3 && knee.z < 0 && knee.e === -55 && knee.sx > 0.2 && knee.sy > 0 && Math.abs(knee.hy) < 0.01, 'knee/shoulder ' + JSON.stringify(knee));
ok(await page.evaluate(() => [...document.querySelectorAll('[data-spseat] option')].some((o) => o.value === '膝枕')), 'seat option knee');
const two = await page.evaluate(async () => { const [, b, c] = vIds(CALL.cur); spIn(b); spIn(c); spMoveIn('《位置：膝枕》', c); spMoveIn('《位置：膝枕》', b); await sleep(1800); return [SP.pos[baseId(c)].a, SP.pos[baseId(b)].a, SP.pos[baseId(b)].e]; });
ok(two[0] === 0 && Math.abs(two[1]) === 28 && two[2] === -55, 'two on knees ' + JSON.stringify(two));
await page.$eval('[data-sp="tog"]', (e) => e.click()); await page.waitForTimeout(800);
ok(await page.evaluate(() => !spOn() && /OFF/.test($('cvSpBtn').textContent) && spIn(vIds(CALL.cur)[0]) === null), 'toggle off');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
