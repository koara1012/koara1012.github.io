// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_love（worker.mjs を作る）のあと、tests で node --no-warnings ui_voices.mjs
// 第160版：🎙 声の使い分け（キャラの設定・試し聞き・保存・通話の声）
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
let ramN = 0; const SYS = [];
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  SYS.push(grok ? body.messages[0].content : body.systemInstruction.parts[0].text);
  let out;
  if (sch.includes('wait_user')) out = { ...(sch.includes('story_event') ? { story_event: true } : {}), lines: [{ speaker: 'アカリ', text: 'ねえ、今日はね、すごく長い話があるんだけど、ちゃんと聞いてくれる？' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['続きの豆知識その' + (++ramN), 'さらに続き'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"hangup"')) out = { messages: ['《声：ハイテンション》やったー！勝ったよ！', 'ふう、落ち着いた'], hangup: false, ...(sch.includes('"wake"') ? { wake: '' } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りの話をした。' };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
const wapi = async (m, p, b) => { const r = await W.fetch(new Request('https://api.test' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); while (waits.length) await waits.shift(); return r.json(); };
await wapi('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
function wav(sec) { const sr = 8000, n = Math.round(sr * sec), b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(200 * Math.sin(i / 5)), 44 + i * 2); return b; }
const k = (await wapi('POST', '/char', { char: { name: 'カレン', prompt: '二つの顔', voice: 'karen', voices: [{ label: 'ハイテンション', voice: 'karen_hi' }] } })).char;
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
await page.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl: 'https://tts.test' })); });

await page.goto('https://app.test/chat/index.html');
await page.waitForTimeout(1200);
// ①キャラの設定：声の使い分けの欄
await page.evaluate(async (id) => { await sync(); openEdit(id); }, k.id); await page.waitForTimeout(500);
ok(await page.evaluate(() => $('edVoices').querySelectorAll('[data-vl]').length === 1 && $('edVoices').querySelector('[data-vl]').value === 'ハイテンション' && $('edVoices').querySelector('[data-vv]').value === 'karen_hi'), 'editor shows the voice list');
await page.click('#edVoiceAdd');
await page.fill('[data-vl="1"]', '泣きそう'); await page.fill('[data-vv="1"]', 'karen_cry');
await page.click('[data-vt="1"]'); await page.waitForTimeout(700);
ok(ttsLog.some((x) => x.startsWith('karen_cry:') && x.includes('泣きそう')), 'try button reads with that voice');
for (let i = 0; i < 3; i++) await page.click('#edVoiceAdd');
ok(await page.evaluate(() => $('edVoiceAdd').style.display === 'none' && $('edVoices').querySelectorAll('[data-vl]').length === 5), 'max 5');
for (let i = 0; i < 3; i++) await page.click('[data-vd="2"]');
await page.click('#edSave'); await page.waitForTimeout(900);
const sv = (await wapi('GET', '/sync')).chars.find((x) => x.id === k.id);
ok(sv && sv.voices.length === 2 && sv.voices[1].label === '泣きそう' && sv.voices[1].voice === 'karen_cry', 'saved to the server');
// ②電話：AIが《声：ハイテンション》と書いたセリフだけ、その声で読む
let r = await wapi('POST', '/call/start', { charId: k.id });
r = await wapi('POST', '/call/connect', { id: r.call.id });
const say = await wapi('POST', '/call/say', { id: r.call.id, text: '勝った？' });
ok(say.lines && say.lines[0] === 'やったー！勝ったよ！' && say.vos && say.vos[0] === 'karen_hi' && say.vos[1] === '', 'call/say: tag stripped, vos per line');
ttsLog.length = 0;
await page.evaluate(async ({ id, d }) => { CALL.cur = { id: 'x', charId: id, group: false }; await speakLines(d.lines, null, d.vos).catch(() => {}); }, { id: k.id, d: say });
await page.waitForTimeout(500);
ok(ttsLog.includes('karen_hi:やったー！勝ったよ！') && ttsLog.some((x) => x.startsWith('karen:') && x.includes('落ち着いた')), 'call reads line 1 with karen_hi, line 2 with karen: ' + JSON.stringify(ttsLog));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
