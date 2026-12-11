// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_text（worker.mjs を作る）のあと、tests で node --no-warnings ui_text.mjs
// 第103版：📚 教材（勉強会の画面から教材を貼る→選んでかける→帯の章→［次の章へ］→記録をコピー）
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
  if (sch.includes('wait_user')) out = { ...(sch.includes('story_event') ? { story_event: true } : {}), ...(sch.includes('study_next') ? { study_next: false } : {}), lines: [{ speaker: 'アカリ', text: 'ねえ、今日はね、すごく長い話があるんだけど、ちゃんと聞いてくれる？' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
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


await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.click('#btnCall'); await page.waitForTimeout(200);
await page.click('#gcPickBox button:has-text("勉強会でかける")'); await page.waitForTimeout(600);
ok(await page.evaluate(() => /教材を貼る・管理する/.test($('gcPickBox').textContent)), 'study sheet has material manager');
await page.click('#gcPickBox [data-txm]'); await page.waitForTimeout(500);
ok(await page.evaluate(() => S.view === 'texts' && /まだ教材がありません/.test($('txBody').textContent)), 'material view');
await page.click('#txNew'); await page.waitForTimeout(200);
await page.fill('#txB', '## 第1章 光合成とは\n- 葉緑体で行う\n確認問題：場所は？（答え：葉緑体）\n## 第2章 材料\n- CO2と水\n## 第3章 まとめ\n- 光');
await page.waitForTimeout(100);
ok(await page.evaluate(() => /章 3つ/.test($('txCnt').textContent)), 'counter shows chapters');
await page.click('#txSave'); await page.waitForTimeout(500);
ok(await page.evaluate(() => /第1章 光合成とは/.test($('txBody').textContent) && /第1章 \/ 全3章/.test($('txBody').textContent)), 'saved; title from first heading');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/text_list.png' });
await page.click('#btnTxBack'); await page.waitForTimeout(400);
await page.click('#btnCall'); await page.waitForTimeout(200);
await page.click('#gcPickBox button:has-text("勉強会でかける")'); await page.waitForTimeout(800);
ok(await page.evaluate(() => !!document.querySelector('#gcPickBox [data-tx]')), 'material appears in study sheet');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/text_sheet.png' });
await page.click('#gcPickBox [data-tx]');
await page.waitForFunction(() => CALL.cur && CALL.screenMode === 'active', null, { timeout: 30000 });
await page.waitForTimeout(800);
ok(SYS.some((x) => x.includes('今の章：第1章「第1章 光合成とは」')), 'server got material');
await page.evaluate(() => gcAsk('はい')); await page.waitForTimeout(1500);
ok(await page.evaluate(() => /📚 第1章 光合成とは（第1章\/3）/.test($('cvMode').textContent)), 'strip shows chapter: ' + await page.evaluate(() => $('cvMode').textContent));
await page.click('#cvMode'); await page.waitForTimeout(200);
ok(await page.evaluate(() => /次の章へ/.test($('gcPickBox').textContent) && /まとめテストへ/.test($('gcPickBox').textContent)), 'menu has next/final');
await page.click('#gcPickBox button:has-text("次の章へ")'); await page.waitForTimeout(2000);
ok(await page.evaluate(() => /第2章\/3/.test($('cvMode').textContent)), 'next chapter from menu');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/text_call.png' });
await page.evaluate(() => endGroupCall()); await page.waitForTimeout(1500);
await page.evaluate(() => openTexts()); await page.waitForTimeout(600);
await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
await page.click('#txBody [data-a="rec"]'); await page.waitForTimeout(800);
const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => document.querySelector('.txCopyOv textarea') ? document.querySelector('.txCopyOv textarea').value : ''));
ok(/【学習の記録】/.test(clip) && /第2章/.test(clip), 'record copied');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
