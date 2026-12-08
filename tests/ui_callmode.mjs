// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_video（worker.mjs を作る）のあと、tests で node --no-warnings ui_callmode.mjs
// 第91版の画面の確かめ：通話の勉強会（📞→📖）と［🎲 遊ぶ］。サーバーは worker を同じプロセスで動かす（AI と声は偽物）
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
  if (sch.includes('wait_user')) out = { lines: [{ speaker: 'アカリ', text: 'ねえ、今日はね、すごく長い話があるんだけど、ちゃんと聞いてくれる？' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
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
await page.evaluate((id) => openChat(id, 'omote'), a.id); await page.waitForTimeout(300);
await page.click('#btnCall'); await page.waitForTimeout(200);
ok(await page.evaluate(() => /勉強会でかける/.test($('gcPickBox').textContent)), '📞 shows normal / study');
await page.click('#gcPickBox [data-pk="1"]'); await page.waitForTimeout(200);
ok(await page.evaluate(() => !!$('stIn')), 'study sheet opens');
await page.fill('#stIn', '中学の数学・一次関数'); await page.click('#gcPickBox [data-go="1"]');
await page.waitForFunction(() => CALL.cur && CALL.cur.answeredAt, null, { timeout: 30000 });
await page.waitForTimeout(800);
ok(SYS.some((x) => x.includes('# 今は勉強会') && x.includes('中学の数学・一次関数')), 'server got study');
ok(await page.evaluate(() => !$('cvMode').hidden && /勉強会：中学の数学/.test($('cvMode').textContent)), 'call shows 📖 line');
await page.screenshot({ path: '/tmp/call_study.png' });
await page.waitForFunction(() => !CALL.cur.busy, null, { timeout: 15000 }).catch(() => {});
await page.click('#cvGameBtn'); await page.waitForTimeout(200);
ok(await page.evaluate(() => /しりとり/.test($('gcPickBox').textContent) && /なぞなぞ/.test($('gcPickBox').textContent)), '🎲 shows 4 games');
ok(await page.evaluate(() => /20の質問/.test($('gcPickBox').textContent) && /ウミガメ/.test($('gcPickBox').textContent) && /読み聞かせ/.test($('gcPickBox').textContent) && !/NGワード|人狼/.test($('gcPickBox').textContent)), '🎲 1:1 has new games, no group-only ones'); // 第99版
await page.click('#gcPickBox [data-pk="0"]');
await page.waitForFunction(() => CALL.cur.game === 'shiritori' && !CALL.cur.busy, null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => /しりとり中/.test($('cvMode').textContent) && $('cvGameBtn').classList.contains('on')), 'game shown in call');
ok(SYS.at(-1).includes('今は遊んでいる：しりとり') || SYS.some((x) => x.includes('今は遊んでいる：しりとり')), 'server got the game');
await page.evaluate(() => applyMode(CALL.cur, { game: 'shiritori', study: CALL.cur.study, info: 'アカリ：本当／ウラ：ごはん' })); // 第99版：画面に出す情報
ok(await page.evaluate(() => /🎲 アカリ：本当／ウラ：ごはん/.test($('cvSub').textContent)), 'game info goes to subtitles');
await page.click('#cvMode'); await page.waitForTimeout(200);
ok(await page.evaluate(() => /アカリ：本当/.test($('gcPickBox').querySelector('.t').textContent)), 'tapping the line shows the info');
await page.click('#gcPickBox [data-pk="x"]'); await page.waitForTimeout(200);
await page.screenshot({ path: '/tmp/call_game.png' });
await page.click('#cvMode'); await page.waitForTimeout(200);
await page.click('#gcPickBox [data-pk="0"]'); // 勉強会をやめる
await page.waitForFunction(() => !CALL.cur.study && !CALL.cur.busy, null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => !CALL.cur.study && !/勉強会/.test($('cvMode').textContent)), 'stop study from the line');
await page.evaluate(() => endCall('me')); await page.waitForTimeout(800);
// グループ通話（表）でも 📖
const og = await wapi('POST', '/ogroup', { group: { name: '表の通話', members: [a.id] } }).catch(() => null);
if (og && og.group) {
  await page.evaluate(async () => { await sync(); });
  await page.evaluate((g) => callGroupAsk(ogroupById ? ogroupById(g) || { id: g, name: '表の通話', members: [] } : null), og.group.id).catch(() => {});
  await page.waitForTimeout(200);
  ok(await page.evaluate(() => /勉強会でかける/.test($('gcPickBox').textContent)), 'group 📞 has study');
  await page.evaluate(() => $('gcPick').classList.remove('on'));
}

// 第93版：ふつうの通話で3分黙っていたら確かめ、さらに1分で切る（時間は進めたことにする）
await page.evaluate((id) => openChat(id, 'omote'), a.id); await page.waitForTimeout(300);
await page.evaluate((id) => startOutgoing(charById(id), true), a.id);
await page.waitForFunction(() => CALL.cur && CALL.cur.answeredAt && !CALL.cur.busy, null, { timeout: 30000 });
await page.waitForTimeout(1500);
const nAsk = SYS.length;
await page.evaluate(() => { CALL.cur.lastUser = Date.now() - 2.5 * 60000; CALL.cur.quietSince = Date.now() - 2.5 * 60000; });
await page.waitForTimeout(2600);
ok(!SYS.slice(nAsk).some((x) => x.includes('聞こえてますか')), 'not yet at 2.5 min');
await page.evaluate(() => { CALL.cur.lastUser = Date.now() - 3.05 * 60000; CALL.cur.quietSince = Date.now() - 10000; }); // 第95版：キャラが10秒前に話し終わったばかり
await page.waitForTimeout(2600);
ok(!SYS.slice(nAsk).some((x) => x.includes('聞こえてますか')), 'no ask 10s after the character finished (counts from the end of speech)');
await page.evaluate(() => { CALL.cur.quietSince = Date.now() - 3.05 * 60000; });
await page.waitForFunction(() => CALL.cur && CALL.cur.sleepStage === 'asked', null, { timeout: 15000 }).catch(() => {});
ok(SYS.slice(nAsk).some((x) => x.includes('聞こえてますか')) && await page.evaluate(() => CALL.cur && CALL.cur.sleepStage === 'asked'), 'asked after 3 min');
await page.evaluate(() => { CALL.cur.askedAt = Date.now() - 50000; });
await page.waitForTimeout(2600);
ok(await page.evaluate(() => !!CALL.cur && CALL.cur.sleepStage === 'asked'), 'not hung up before 1 min');
await page.evaluate(() => { sleepUser(CALL.cur); }); // 返事をしたら、数え直し
ok(await page.evaluate(() => CALL.cur.sleepStage === null && Date.now() - CALL.cur.lastUser < 3000), 'answering resets');
await page.evaluate(() => { CALL.cur.lastUser = Date.now() - 3.05 * 60000; CALL.cur.quietSince = Date.now() - 3.05 * 60000; });
await page.waitForFunction(() => CALL.cur && CALL.cur.sleepStage === 'asked', null, { timeout: 15000 }).catch(() => {});
await page.evaluate(() => { CALL.cur.askedAt = Date.now() - 61000; });
await page.waitForFunction(() => !CALL.cur, null, { timeout: 40000 }).catch(() => {});
ok(SYS.some((x) => x.includes('また今度')) && await page.evaluate(() => !CALL.cur), 'said bye and hung up after 1 more min');
const lastLog = (await wapi('GET', '/sync?since=0')).messages.filter((m) => m.kind === 'callog').at(-1);
ok(lastLog && lastLog.meta && lastLog.meta.by === 'idle', 'callog says idle');

// 第95版：裏のグループ通話で、通話中に［🗣 しゃべり続ける］
await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.evaluate((id) => startGroupCall(groupById(id), true), g.id);
await page.waitForFunction(() => CALL.cur && CALL.cur.answeredAt && !CALL.cur.busy, null, { timeout: 30000 });
ok(await page.evaluate(() => !$('cvRmbBtn').hidden && !rmbIds(CALL.cur).length), '🗣 button shown in ura group call');
await page.click('#cvRmbBtn'); await page.waitForTimeout(200);
await page.click('#gcPickBox [data-pk="0"]');
await page.waitForFunction(() => rmbIds(CALL.cur).length === 1, null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => rmbIds(CALL.cur).length === 1 && /1人/.test($('cvRmbBtn').textContent) && $('cvRmbBtn').classList.contains('on')), 'turned on one rambler');
await page.click('#cvRmbBtn'); await page.waitForTimeout(200);
await page.click('#gcPickBox [data-pk="0"]');
await page.waitForFunction(() => rmbIds(CALL.cur).length === 0, null, { timeout: 15000 }).catch(() => {});
ok(await page.evaluate(() => rmbIds(CALL.cur).length === 0 && !$('cvRmbBtn').classList.contains('on')), 'turned off');
await page.evaluate(() => endGroupCall()); await page.waitForTimeout(500);

// 第96版：［🖼 写真］（裏の1対1でアルバムの写真）
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP4z8DAwMDAxMDAwMAAAA0IAQH0b2zZAAAAAElFTkSuQmCC', 'base64');
await page.evaluate((id) => openChat(id, 'ura'), a.id); await page.waitForTimeout(300);
await page.evaluate((id) => startOutgoing(charById(id), true, { ura: true }), a.id);
await page.waitForFunction(() => CALL.cur && CALL.cur.answeredAt && !CALL.cur.busy, null, { timeout: 30000 });
ok(await page.evaluate(() => !$('cvAlbumBtn').hidden && $('cvCamBtn').hidden), '🖼 shown in ura call (camera is not)');
const nPic = SYS.length;
await page.setInputFiles('#cvAlbumIn', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
await page.waitForFunction(() => $('gcPick').classList.contains('on') && !!$('albumCm'), null, { timeout: 5000 }).catch(() => {});
ok(await page.evaluate(() => !!$('albumCm') && !!document.querySelector('#gcPickBox img')), 'preview + comment box after choosing');
await page.fill('#albumCm', '去年の夏に撮ったんだ'); await page.click('#gcPickBox [data-al="send"]');
await page.waitForFunction((n) => !CALL.cur.busy && document.querySelector('#cvSub .me.photo'), nPic, { timeout: 20000 }).catch(() => {});
await page.waitForTimeout(800);
ok(SYS.slice(nPic).some((x) => x.includes('アルバム')), 'album photo sent to the AI');
ok(await page.evaluate(() => /去年の夏に撮ったんだ/.test($('cvSub').textContent)), 'comment shown in subtitles');
ok(await page.evaluate(() => /前に撮った写真を見せました/.test($('cvSub').textContent) && !CALL.cur.video), 'subtitle shows it, camera stays off');
await page.evaluate(() => endCall('me')); await page.waitForTimeout(800);
const talk = (await wapi('GET', '/sync?since=0')).messages.filter((m) => m.charId === a.id + '#ura');
ok(!JSON.stringify(talk).includes('base64') && !talk.some((m) => m.kind === 'image' || m.image), 'photo not left in the talk');

// 第98版：2台の iPhone：着信は両方に出るが、片方で出たらもう片方はすぐ止まる・二重に出られない
const ctx2 = await browser.newContext({ viewport: { width: 375, height: 667 } });
const p2 = await ctx2.newPage();
p2.on('dialog', (d) => d.accept());
p2.on('pageerror', (e) => { fails++; console.log('PAGE ERROR', e.message); });

await p2.route('https://app.test/**', (r) => { const p = new URL(r.request().url()).pathname; try { r.fulfill({ body: readFileSync(REPO + p), contentType: p.endsWith('.html') ? 'text/html' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); } catch (_) { r.fulfill({ status: 404, body: '' }); } });
await p2.route('https://tts.test/**', async (r) => {
  const req = r.request();
  if (req.url().includes('/health')) return r.fulfill({ body: '{"ok":true}' });
  const b = JSON.parse(req.postData() || '{}'); ttsLog.push(b.voice + ':' + b.input);
  await new Promise((res) => setTimeout(res, 150));
  r.fulfill({ body: wav(Math.min(2.5, 0.5 + b.input.length * 0.05)), contentType: 'audio/wav' });
});
await p2.route('https://api.test/**', async (r) => {
  const req = r.request();
  const res = await W.fetch(new Request(req.url(), { method: req.method(), headers: { 'X-App-Token': 'pw', 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() }), env, ctx);
  while (waits.length) await waits.shift();
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
});
await p2.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl: 'https://tts.test' })); });
await p2.goto('https://app.test/chat/index.html'); await p2.waitForTimeout(1200);
ok(await page.evaluate(() => devId()) !== await p2.evaluate(() => devId()), 'each iPhone has its own id');
await page.evaluate(() => { CALL.cur = null; }); 
await wapi('POST', '/mc/test', { who: 'pick', charId: a.id, force: true });
await page.evaluate(() => sync()); await p2.evaluate(() => sync());
await page.waitForFunction(() => CALL.screenMode === 'incoming', null, { timeout: 10000 }).catch(() => {});
await p2.waitForFunction(() => CALL.screenMode === 'incoming', null, { timeout: 10000 }).catch(() => {});
ok(await page.evaluate(() => CALL.screenMode === 'incoming') && await p2.evaluate(() => CALL.screenMode === 'incoming'), 'both iPhones ring');
await page.evaluate(() => answerCall());
await page.waitForFunction(() => CALL.cur && CALL.cur.answeredAt, null, { timeout: 15000 }).catch(() => {});
await p2.waitForFunction(() => CALL.screenMode !== 'incoming' || /もう一方/.test($('cvStat') ? $('cvStat').textContent : document.body.textContent), null, { timeout: 8000 }).catch(() => {});
ok(await p2.evaluate(() => CALL.screenMode !== 'incoming' || /もう一方の iPhone で出ました/.test(document.body.textContent)), 'other iPhone stops ringing');
await p2.waitForTimeout(2000);
ok(await p2.evaluate(() => !CALL.cur || CALL.screenMode !== 'incoming'), 'other iPhone closed the call screen');
const tok = await p2.evaluate(async () => { try { await api('POST', '/call/answer', { id: (S.calls[0] || {}).id || 'x', dev: devId() }); return 'answered'; } catch (e) { return e.message; } });
ok(/もう一方|切れ|見つかりません/.test(tok), 'other iPhone cannot join: ' + tok);
await page.evaluate(() => endCall('me')); await page.waitForTimeout(800);
// この iPhone の名前と、設定の控え
await p2.evaluate(() => { $('devNameIn').value = '予備'; $('devNameIn').dispatchEvent(new Event('change')); });
await p2.evaluate(() => prefsPush()); await page.evaluate(() => prefsPush());
const devs = (await wapi('GET', '/device/prefs?list=1')).devices.filter((x) => x.dev);
ok(devs.length === 2 && devs.some((x) => x.name === '予備'), 'prefs kept per iPhone (with name)');
await ctx2.close();
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
