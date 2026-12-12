// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_illust（worker.mjs を作る）のあと、tests で node --no-warnings ui_illust.mjs
// 第105版：裏の通話の🎨 挿絵モード（ボタン・帯・映っている子の選択と記憶・状況・指示）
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
  const res = await W.fetch(new Request(req.url(), { method: req.method(), headers: { 'X-App-Token': 'pw', 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() }), env, ctx);
  while (waits.length) await waits.shift();
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
});
await page.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl: 'https://tts.test' })); });

await page.goto('https://app.test/chat/index.html');
await page.waitForTimeout(1200);


const BODIES = [];
page.on('request', (rq) => { if (rq.url().includes('/gcall/say') && rq.method() === 'POST') { try { BODIES.push(JSON.parse(rq.postData() || '{}')); } catch (_) {} } });
await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.evaluate((id) => startGroupCall(S.groups.find((x) => x.id === id), true, undefined, undefined, true), g.id);
await page.waitForFunction(() => CALL.cur && CALL.screenMode === 'active', null, { timeout: 30000 });
await page.waitForTimeout(800);
ok(await page.evaluate(() => !$('cvIllBtn').hidden && $('cvIllBtn').textContent.includes('OFF')), 'illust button in ura call');
await page.click('#cvIllBtn'); await page.waitForTimeout(800);
ok(await page.evaluate(() => CALL.cur.illust && $('cvIllBtn').textContent.includes('ON') && /挿絵モード/.test($('cvMode').textContent) && /挿絵を送る/.test($('cvAlbumBtn').textContent)), 'mode on: strip + album label');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
await page.setInputFiles('#cvAlbumIn', { name: 'a.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(600);
ok(await page.evaluate(() => /この挿絵を送る/.test($('gcPickBox').textContent) && document.querySelectorAll('#gcPickBox .illWho').length >= 2 && !document.querySelector('#gcPickBox .illWho.on') && $('albumCm').placeholder.includes('空欄でもOK')), 'sheet: chips + instruction box');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/illust_sheet.png' });
await page.click('#gcPickBox [data-al="send"]'); await page.waitForTimeout(300);
ok(await page.evaluate(() => $('gcPick').classList.contains('on')), 'must choose someone');
await page.click('#gcPickBox .illWho >> nth=1');
await page.fill('#albumCm', '夕方の教室で言い争っている');
await page.click('#gcPickBox [data-al="send"]'); await page.waitForTimeout(2500);
const sent = BODIES.find((b) => b.photo);
ok(sent && sent.album && Array.isArray(sent.who) && sent.who.length === 1 && sent.text === '夕方の教室で言い争っている', 'sent with who + instruction');
ok(SYS.some((x) => x.includes('🎨 挿絵モード')), 'server used illust rule');
await page.setInputFiles('#cvAlbumIn', { name: 'b.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(600);
ok(await page.evaluate(() => document.querySelectorAll('#gcPickBox .illWho.on').length === 1 && document.querySelectorAll('#gcPickBox .illWho')[1].classList.contains('on')), 'previous choice remembered');
await page.click('#gcPickBox [data-al="x"]');
await page.click('#cvIllBtn'); await page.waitForTimeout(800);
ok(await page.evaluate(() => !CALL.cur.illust && /写真/.test($('cvAlbumBtn').textContent)), 'mode off');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
