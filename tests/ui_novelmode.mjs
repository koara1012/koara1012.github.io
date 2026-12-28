// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_video（worker.mjs を作る）のあと、tests で node --no-warnings ui_novelmode.mjs
// 第90版の画面の確かめ：ノベル画面（chat/novel.html）の［選択肢］［📖勉強会］［4択］。サーバーは worker を同じプロセスで動かす（AI と声は偽物）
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
ok(await page.evaluate(() => /統合 第\d+回/.test(VERSION_TEXT) && $('#modes').style.display !== 'none' && $('#mFour').hidden), 'version + mode buttons (4択 hidden)');
// ①選択肢モード
await page.click('#mChoice'); await page.waitForTimeout(800);
ok(await page.evaluate(() => ROOM.choice === true && $('#mChoice').classList.contains('on')), 'choice mode on');
await page.waitForFunction(() => document.querySelectorAll('#choiceOv .chB:not(.sub)').length === 4, null, { timeout: 8000 });
ok(CHO.at(-1).includes('ノベルゲームの選択肢'), 'talk choices from server (ura)');
await page.screenshot({ path: '/tmp/nv_choice.png' });
await page.mouse.click(100, 60); await page.waitForTimeout(300); // 画面をさわっても入力欄は開かない
ok(await page.evaluate(() => !$('#inputOv').classList.contains('show')), 'no input box in choice mode');
const before = REP.length;
await page.click('#choiceOv .chB[data-ch="1"]');
await page.waitForFunction(() => state === 'thinking', null, { timeout: 5000 }).catch(() => {});
await page.waitForFunction((n) => typeof state !== 'undefined' && state === 'idle' && document.querySelectorAll('#choiceOv .chB:not(.sub)').length === 4, null, { timeout: 15000 }).catch(() => {});
ok(REP.length > before && REP.at(-1).includes('（そっと手を握る）'), 'picked choice was sent');
ok((await wapi('GET', '/sync?since=0')).messages.some((m) => m.charId === a.id + '#ura' && m.sender === 'me' && m.text === '（そっと手を握る）'), 'saved as your message');
// ②勉強会（4択）
await page.click('#mStudy'); await page.waitForTimeout(200);
ok(await page.evaluate(() => $('#studyOv').classList.contains('show')), 'study panel opens');
await page.fill('#stSubject', '中学の数学・一次関数・やさしめ'); await page.check('#stFour'); await page.click('#stStart');
await page.waitForFunction(() => state === 'idle' && /y = 2x/.test($('#choiceOv').textContent), null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => ROOM.study && ROOM.study.four && !ROOM.choice && !$('#mFour').hidden && $('#mFour').classList.contains('on') && !$('#mChoice').classList.contains('on') && /一次関数/.test($('#studyTag').textContent)), 'study + 4択 on, choice off, tag shown');
ok(REP.at(-1).includes('今は勉強会の時間。内容：中学の数学・一次関数・やさしめ') && REP.at(-1).includes('今から勉強会を始める'), 'study start sent + note passed');
ok(CHO.at(-1).includes('正解はちょうど1つ') && (await page.textContent('#choiceOv')).includes('y = 2x + 1'), 'answer choices shown');
await page.screenshot({ path: '/tmp/nv_study.png' });
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('novel.studyHist'))[0] === '中学の数学・一次関数・やさしめ'), 'subject remembered');
// ③4択をやめる → 打ち込める
await page.click('#mFour'); await page.waitForTimeout(300);
ok(await page.evaluate(() => !ROOM.study.four && !$('#choiceOv').classList.contains('show')), '4択 off hides choices');
await page.mouse.click(100, 60); await page.waitForTimeout(300);
ok(await page.evaluate(() => $('#inputOv').classList.contains('show')), 'input opens again');
await page.click('#cancel');
// ④勉強会を終える
const nEnd = REP.length;
await page.click('#mStudy'); await page.click('#stEnd');
await page.waitForFunction(() => state === 'thinking', null, { timeout: 5000 }).catch(() => {});
await page.waitForFunction(() => state === 'idle', null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => !ROOM.study && $('#mFour').hidden && !$('#studyTag').classList.contains('show')), 'study ended');
ok(REP.length > nEnd && REP.at(-1).includes('勉強会はここまで') && !REP.at(-1).includes('今は勉強会の時間'), 'end message sent, no note');
// ⑤第32回（LINE風 第104版）：立ち絵の画面で教材を貼る → その教材で始まる
await page.click('#mStudy'); await page.waitForTimeout(800);
ok(await page.evaluate(() => /＋ 教材を貼る/.test($('#stTx').textContent)), 'paste button in study panel');
await page.click('#stTx [data-txnew]'); await page.waitForTimeout(200);
await page.fill('#txPB', '## 第1章 光合成とは\n- 葉緑体で行う\n確認問題：場所は？（答え：葉緑体）\n## 第2章 材料\n- CO2と水');
await page.waitForTimeout(100);
ok(await page.evaluate(() => /章 2つ/.test($('#txPC').textContent)), 'paste counter');
await page.screenshot({ path: '/tmp/nv_txpaste.png' });
const nTx = REP.length;
await page.click('#stTx [data-txsave]');
await page.waitForFunction(() => state === 'idle' && ROOM.study && ROOM.study.textId, null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => ROOM.study && ROOM.study.textId && /📚 第1章 光合成とは（第1章\/全2）/.test($('#studyTag').textContent)), 'started with pasted text: ' + await page.evaluate(() => $('#studyTag').textContent));
ok((await wapi('GET', '/texts')).texts.some((t) => t.chapters.length === 2), 'saved to server list');
ok(REP.length > nTx && REP.at(-1).includes('今の章：第1章') && REP.at(-1).includes('葉緑体で行う'), 'ura reply got the chapter');
await page.click('#mStudy'); await page.waitForTimeout(800);
ok(await page.evaluate(() => /次の章へ/.test($('#stTxCtl').textContent)), 'chapter controls');
await page.click('#stTxCtl [data-tg="next"]');
await page.waitForFunction(() => state === 'idle' && /第2章\/全2/.test($('#studyTag').textContent), null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => /第2章\/全2/.test($('#studyTag').textContent)) && REP.at(-1).includes('今の章：第2章'), 'next chapter by button');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
