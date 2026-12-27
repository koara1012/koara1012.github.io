// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_story（worker.mjs を作る）のあと、tests で node --no-warnings ui_story.mjs
// 第100版：グループ通話のストーリーモード（📞→🎭→お話を書く→はじめる→帯の進み具合→記録→続きから）。サーバーは worker を同じプロセスで動かす（AI と声は偽物）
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

await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.click('#btnCall'); await page.waitForTimeout(200);
ok(await page.evaluate(() => /ストーリーではじめる/.test($('gcPickBox').textContent)), '📞 shows story option');
await page.click('#gcPickBox button:has-text("ストーリーではじめる")'); await page.waitForTimeout(500);
ok(await page.evaluate(() => S.view === 'story' && /まだお話がありません/.test($('stBody').textContent)), 'story list (empty)');
// 第142版：物語のひな形
await page.click('#stTpl'); await page.waitForTimeout(300);
ok(await page.evaluate(() => ['見つけてもらう人', '隊長', '転校生', '看病', '記憶をなくした人', '雨の日の傘', '誕生日を知られていた', 'なくし物', '傷が早く治る', '動物と心', '最後の言葉', '才能が見える', '抱きしめると眠れる', '遭難', '時間が巻き戻る', '宝くじ', '幽霊が見える', '最後の地図', '停電の夜', '迷子の子', '入院先', 'いじめていた子', '面接官はあなた', '借金の相手', '人気者になったあなた'].every((w) => $('gcPickBox').textContent.includes(w))), 'template sheet (7)');
await page.click('#gcPickBox button:has-text("見つけてもらう人")'); await page.waitForTimeout(400);
const tp = await page.evaluate(() => ({ t: $('stT').value, ev: $('stEv').value.split('\n').length, rels: [...document.querySelectorAll('#stBody [data-rel]')].map((x) => x.value) }));
ok(/見つけてくれた子/.test(tp.t) && tp.ev === 5 && tp.rels.length >= 2 && /最初に気づく子/.test(tp.rels[0]) && /同じ集まり/.test(tp.rels[1]), 'template fills editor ' + JSON.stringify(tp).slice(0, 160));
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/story_tpl.png' });
await page.click('#stCancel'); await page.waitForTimeout(200);
// 第145版：部隊長（ヘブバンの世界・任務を引き直す）
await page.click('#stTpl'); await page.waitForTimeout(300);
await page.click('#gcPickBox button:has-text("部隊長")'); await page.waitForTimeout(400);
const hb = await page.evaluate(() => ({ sit: $('stSit').value, ev: $('stEv').value.split('\n').length, rand: ST.edit.rand, hint: /引き直されます/.test($('stBody').textContent) }));
ok(/キャンサー/.test(hb.sit) && /部隊長/.test(hb.sit) && hb.ev === 6 && hb.rand === 'hbr' && hb.hint, 'hbr template ' + JSON.stringify(hb).slice(0, 120));
await page.click('#stSave'); await page.waitForTimeout(800);
const saved = await wapi('GET', '/stories');
const hs = saved.stories.find((x) => x.rand === 'hbr');
ok(hs && /キャンサー/.test(hs.situation), 'rand saved on server');
const rr = await page.evaluate(() => { const x = ST.list.find((y) => y.rand === 'hbr'); const seen = new Set(); for (let i = 0; i < 12; i++) seen.add(stReroll(x).situation); return seen.size; });
ok(rr >= 3, 'missions vary (' + rr + ')');
// 第150版：デート
const dt = await page.evaluate(() => { const t = STORY_TPL.find((x) => x.k === 'date'); ST.edit = stFromTpl(t); renderStoryEdit(); const set = new Set(); for (let i = 0; i < 10; i++) set.add(stReroll(ST.edit).events.join('|')); return { sit: $('stSit').value, ev: $('stEv').value.split('\n').length, role: $('stUR').value, hint: /デートのプラン/.test($('stBody').textContent), n: set.size }; });
ok(/デートの日/.test(dt.sit) && dt.ev === 6 && /不釣り合い/.test(dt.role) && dt.hint && dt.n >= 5, 'date template ' + JSON.stringify({ ev: dt.ev, hint: dt.hint, n: dt.n }));
await page.click('#stCancel'); await page.waitForTimeout(200);
await page.click('#stNew'); await page.waitForTimeout(200);
ok(await page.evaluate(() => document.querySelectorAll('#stBody [data-rel]').length === 3), 'relation box per member');
await page.fill('#stT', '屋上で雨宿り'); await page.fill('#stUN', 'ハルト'); await page.fill('#stUR', '転校生');
await page.fill('#stSit', '放課後の屋上'); await page.fill('#stEv', '雨が降り出す\n停電する');
await page.fill(`#stBody [data-rel="${a.id}"]`, '幼なじみ');
await page.click('#stSave'); await page.waitForTimeout(400);
ok(await page.evaluate(() => /屋上で雨宿り/.test($('stBody').textContent) && /出来事 2つ/.test($('stBody').textContent) && /関係：アカリ/.test($('stBody').textContent)), 'saved and listed');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/story_list.png' });
await page.click('#stBody [data-a="copy"]'); await page.waitForTimeout(200);
ok(await page.inputValue('#stT') === '屋上で雨宿り（コピー）' && await page.inputValue(`#stBody [data-rel="${a.id}"]`) === '幼なじみ', 'copy opens editor with same content');
await page.click('#stCancel'); await page.waitForTimeout(200);
await page.click('#stBody [data-a="edit"]'); await page.waitForTimeout(200);
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/story_edit.png', fullPage: true });
await page.click('#stCancel'); await page.waitForTimeout(200);
await page.click('#stBody [data-a="go"]');
await page.waitForFunction(() => CALL.cur && CALL.screenMode === 'active', null, { timeout: 30000 });
await page.waitForTimeout(800);
ok(await page.evaluate(() => /🎭 屋上で雨宿り（出来事 0\/2）/.test($('cvMode').textContent) && !$('cvMode').hidden), 'strip shows story progress');
ok(SYS.some((x) => x.includes('ストーリーモード') && x.includes('アカリとユーザーの関係：幼なじみ')), 'server got story');
for (let i = 0; i < 7; i++) { await page.evaluate(() => gcAsk('うん')); await page.waitForTimeout(300); }
await page.waitForFunction(() => /出来事 1\/2/.test($('cvMode').textContent), null, { timeout: 20000 }).catch(() => {});
ok(await page.evaluate(() => /出来事 1\/2/.test($('cvMode').textContent)), 'progress updates after event');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/story_call.png' });
// 第109版：途中で展開を足す・書き直す
await page.click('#cvMode'); await page.waitForTimeout(800);
ok(await page.evaluate(() => /展開を追加・編集/.test($('gcPickBox').textContent) && /✓ 1\. 雨が降り出す/.test($('gcPickBox').textContent) && $('stUp').value === '停電する'), 'edit sheet: done + upcoming');
await page.fill('#stUp', '停電する\n誰かが歌い出す'); await page.check('#stUpNow');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/story_editsheet.png' });
await page.click('#gcPickBox [data-se="ok"]'); await page.waitForTimeout(800);
ok(await page.evaluate(() => /出来事 1\/3/.test($('cvMode').textContent) && /これからの出来事を2つに/.test($('cvSub').textContent)), 'strip updated after edit');
await page.evaluate(() => endGroupCall()); await page.waitForTimeout(1500);
ok(await page.evaluate(() => /ストーリー「屋上で雨宿り」/.test($('chatBody') ? $('chatBody').textContent : document.body.textContent)), 'record bubble shows story');
await page.click('[data-gclog]'); await page.waitForTimeout(600);
ok(await page.evaluate(() => $('glogCont').textContent.includes('ストーリーの続きから') && $('glogContAll').hidden), 'log view: one continue button');
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
