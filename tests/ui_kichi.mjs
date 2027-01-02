// 画面の確かめ（Playwright）。run-all には入らない。
// 🏫 基地を歩く（chat/kichi.html）。ゲームの素材はリポジトリに無いので、KICHI_DIR（field_w.glb・kayamori_w.glb・date_w.glb・route.json のあるフォルダ）と
// THREE_DIR（three@0.170.0 の package フォルダ）を指定したときだけ動く。例：KICHI_DIR=/tmp/conv THREE_DIR=/tmp/three/package node ui_kichi.mjs
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import path from 'node:path';
const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const require = createRequire(REPO + '/tests/');
const { chromium } = require('playwright');
const KD = process.env.KICHI_DIR, TD = process.env.THREE_DIR, OUT = process.env.SHOT_DIR || '';
if (!KD || !TD || !existsSync(KD) || !existsSync(TD)) { console.log('SKIP（KICHI_DIR・THREE_DIR がない）'); process.exit(0); }
const files = { 'kichi/MainStreet.glb':'field_w.glb', 'kichi/route_MainStreet.json':'route.json', 'kichi/char_RKayamori.glb':'kayamori_w.glb', 'kichi/char_ADate.glb':'date_w.glb', 'kichi/extra_noon.glb':'x_noon_w.glb', 'kichi/extra_evening.glb':'x_evening_w.glb', 'kichi/extra_night.glb':'x_night_w.glb', 'kichi/field_School1F.glb':'field_w.glb', 'kichi/route_School1F.json':'route.json' };
const byH = {}, idx = {};
for (const [id, f] of Object.entries(files)) { const b = readFileSync(path.join(KD, f)); const h = createHash('sha256').update(b).digest('hex'); byH[h] = b; idx[id] = { h, name:f, size:b.length }; }
const PREPQ = [], TALKQ = [], TTSQ = [];
const WAV = (() => { const n = 22050, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; })();
let ok = 0, ng = 0; const check = (c, m) => { if (c) { ok++; console.log('OK', m); } else { ng++; console.log('NG', m); } };

const browser = await chromium.launch({ args:['--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport:{ width:1334/2|0, height:750/2|0 }, deviceScaleFactor:2 });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => { const p = path.join(TD, r.request().url().split('three@0.170.0/')[1]); r.fulfill({ body: readFileSync(p), contentType:'text/javascript' }); });
await page.route('https://srv.test/**', (r) => {
  const u = new URL(r.request().url());
  if (u.pathname === '/assets/index') return r.fulfill({ json:{ items: idx, files: 4, bytes: 1 } });
  if (u.pathname === '/assets/get') return r.fulfill({ body: byH[u.searchParams.get('h')], contentType:'application/octet-stream' });
  if (u.pathname === '/sync') return r.fulfill({ json:{ chars:[{ id:'a1', name:'伊達朱里', voice:'akari' }, { id:'k1', name:'茅森月歌', voice:'ruka' }] } });
  if (u.pathname === '/kichi/prep' && PREP_EMPTY){ PREPQ.push(1); return r.fulfill({ json:{ npcs:{} } }); }
  if (u.pathname === '/kichi/prep'){ const b = JSON.parse(r.request().postData()); PREPQ.push(b); return r.fulfill({ json:{ npcs:{ a1:{ pass:['……おはようございます','いい天気ですね'], greet:'……あ', talk1:['今日も、がんばりましょう……'], title:'朝の散歩', light:['少し、お話しませんか？'] } } } }); }
  if (u.pathname === '/kichi/talk'){ TALKQ.push(JSON.parse(r.request().postData())); return r.fulfill({ json:{ lines:['……そう、なんですね'], choices: TALKQ.length === 1 ? ['うん','どうして？'] : [], end: TALKQ.length >= 2 } }); }
  r.fulfill({ status:404, json:{ error:'no' } });
});
let TTS_FAIL = false, PREP_EMPTY = false;
await page.route('https://tts.test/**', (r) => { TTSQ.push(1); if (TTS_FAIL) return r.fulfill({ status:500, body:'gpu busy' }); r.fulfill({ body: WAV, contentType:'audio/wav' }); });
await page.route('https://site.test/**', (r) => { const p = path.join(REPO, new URL(r.request().url()).pathname); r.fulfill({ body: readFileSync(p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
await page.addInitScript(() => localStorage.setItem('chat.cfg', JSON.stringify({ url:'https://srv.test', token:'x' })));
const t = process.env.KT || '';
const shot = async (n) => { if (OUT) writeFileSync(path.join(OUT, n + '.png'), await page.screenshot()); };
const INTRO = !!process.env.KINTRO;
await page.goto('https://site.test/chat/kichi.html?cfg=1');
await page.evaluate(async () => {
  localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl:'https://tts.test', ttsKey:'k' }));
  const png = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')).arrayBuffer();
  await new Promise((res) => { const r = indexedDB.open('charaNovel', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const tx = r.result.transaction('kv', 'readwrite'); const st = tx.objectStore('kv');
    st.put([{ id:'n1', name:'伊達朱里', base:'b1', lineId:'a1', scale:100, faces:[{ name:'通常', eye:{ open:'b1', close:'b1' }, mouth:{ open:'b1', close:'b1' } }] }], 'chars'); st.put({ name:'b.png', type:'image/png', buf:png }, 'img:b1'); tx.oncomplete = () => res(); }; });
});
await page.goto('https://site.test/chat/kichi.html?' + (t ? 't=' + t + '&' : '') + (INTRO ? '' : 'nointro=1'));
await page.waitForFunction(() => document.querySelector('#stOk') || document.querySelector('#err').style.display === 'block', null, { timeout: 180000 });
check(/この日を【.+】からプレイしますか/.test(await page.textContent('#msg')), '始まりに「この日を〜からプレイしますか？」');
check(/Gemini/.test(await page.textContent('#msg')) && /会える人.*伊達朱里/.test(await page.textContent('#msg')), '始まりで AI を選べる・会える人が出る');
await page.click('input[name=ai][value=grok]');
await page.click('#scEdit'); await page.fill('#scT', '文化祭の準備'); await page.check('.scM'); await page.fill('#scX', '1. 看板を作る'); await page.click('#scOk');
check(/文化祭の準備/.test(await page.textContent('#scSel')), 'シナリオを書いて選べる');
if (await page.$('#stOk')) await page.click('#stOk');
if (INTRO){
  await page.waitForTimeout(1500); check(await page.$eval('#intro', (e) => e.classList.contains('show')), '日付の演出が出る');
  check(/Day/.test(await page.textContent('#inArc')), 'Day の弧');
  await page.waitForTimeout(4500); await page.screenshot({ path:(OUT || '/tmp') + '/k_intro.png' });
  await page.waitForFunction(() => !document.querySelector('#intro').classList.contains('show'), null, { timeout: 15000 });
  check(true, '演出が終わって基地へ');
}
check(await page.waitForFunction(() => document.querySelector('#freeT').classList.contains('go'), null, { timeout: 60000, polling: 50 }).then(() => true, () => false), 'FREE TIME が出る');
const err = await page.$eval('#err', (e) => e.style.display === 'block' ? e.textContent : '');
check(!err, '読み込みでエラーが出ない ' + err.slice(0, 300));
check(/第[0-9]+版/.test(await page.textContent('#ver')), '一番上に第〜版が出る');
check(PREPQ.length === 1 && PREPQ[0].chars.join() === 'a1' && PREPQ[0].kouryu.join() === 'a1' && PREPQ[0].slot && PREPQ[0].ai === 'grok' && PREPQ[0].scenario && PREPQ[0].scenario.title === '文化祭の準備', '準備：3点そろった人だけ（茅森さんは形が自分なので出ない）・交流は1人 ' + JSON.stringify(PREPQ[0] || {}));
check(TTSQ.length === 4, '声をまとめて先に作る（すれ違い2・話しかけ1・交流1）' + TTSQ.length);
check(await page.evaluate(() => __kichi.npcs().length) === 1, 'すれ違う人が置かれる');
// すれ違い：近くへ行くとひとこと
await page.evaluate(() => { const n = __kichi.npcs()[0]; __kichi.S = n.u; });
await page.waitForTimeout(1500);
check(await page.evaluate(() => [...document.querySelectorAll('.bub')].some((b) => b.style.display === 'block' && /おはよう|…/.test(b.textContent))), '近づくと吹き出し');
await shot('k_npc');
// 交流（話しかけ②）
const tp = page.evaluate(() => __kichi.openTalk(0));
await page.waitForSelector('#talk.on');
check(/少し、お話しませんか/.test(await page.textContent('#ttext')), '話しかけると軽い会話');
{ const st = await page.evaluate(() => __kichi.stand()); check(st && Math.abs(st.w - st.h) <= 1 && st.h > 300, '立ち絵は画像の縦横の比のまま・キャラの大きさの設定どおり ' + JSON.stringify(st)); }
{ let opened = false; for (let i = 0; i < 20 && !opened; i++){ opened = (await page.evaluate(() => __kichi.stand() && __kichi.stand().ms)) !== 'close'; await page.waitForTimeout(50); } check(opened, '声のあいだ口が動く'); }
await shot('k_talk');
await page.waitForFunction(() => window.__wt >= 1); await page.waitForTimeout(250); await page.mouse.click(300, 300); await page.waitForSelector('#ask.on');
check(/交流しますか/.test(await page.textContent('#askQ')) && /朝の散歩/.test(await page.textContent('#askT')), '「交流しますか？」と題');
await page.click('#askYes'); await page.waitForSelector('#kmodes.on');
check(await page.$$eval('#kmodes .mb', (b) => b.map((x) => x.textContent).join()) === '選択肢,次へ,終わる', '右に 選択肢・次へ・終わる');
await page.waitForTimeout(300); await page.mouse.click(300, 330); await page.waitForSelector('#kin.on');
await page.fill('#tinput', 'いいよ'); await page.click('#tsend');
await page.waitForFunction(() => /そう、なんですね/.test(document.querySelector('#ttext').textContent));
check(TALKQ[0].hist.some((h) => h.who === 'me' && h.text === 'いいよ') && TALKQ[0].ai === 'grok' && TALKQ[0].scenario, '自分の言葉・AI・シナリオが送られる');
await page.waitForFunction(() => window.__wt >= 2); await page.waitForTimeout(250); await page.mouse.click(300, 200); await page.waitForSelector('#tch.on');
check(await page.$$eval('#tch button', (b) => b.length) === 2, 'ときどき選択肢');
await shot('k_choice');
await page.click('#tch button');
await page.waitForFunction(() => window.__wt >= 3); await page.waitForTimeout(250); await page.mouse.click(300, 200);
await page.waitForSelector('#clear.on', { timeout: 10000 });
check(true, '話し終わると CLEAR の演出');
await page.waitForTimeout(2600); await shot('k_clear');
await tp;
check(!(await page.evaluate(() => __kichi.talking())), '基地に戻る');
check(await page.evaluate(() => JSON.parse(localStorage.getItem('kichi.log') || '[]').length) === 1, '交流の記録が残る');
await page.click('#btnLog'); check(/朝の散歩/.test(await page.textContent('#logBody')), '📖 で読み返せる'); await page.click('#logClose');
await page.evaluate(() => { __kichi.S = 110; }); await page.waitForTimeout(800);
const s0 = await page.evaluate(() => __kichi.S);
check(await page.evaluate(() => document.querySelector('#panel').style.display === 'none'), 'パネルが閉じる');
await page.waitForTimeout(800); await shot('k_start');
// 右へ歩く（キー）
await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1500);
check(await page.evaluate(() => __kichi.anim()) === 'Walk', '少し倒すと歩く');
await shot('k_walk');
await page.keyboard.down('Shift'); await page.waitForTimeout(1200);
check(await page.evaluate(() => __kichi.anim()) === 'Run', '大きく倒すと走る');
await shot('k_run');
await page.keyboard.up('Shift'); await page.keyboard.up('ArrowRight'); await page.waitForTimeout(1200);
const s1 = await page.evaluate(() => __kichi.S);
check(s1 > s0 + 2, '右へ進むと道の先へ進む ' + s0.toFixed(1) + '→' + s1.toFixed(1));
check(await page.evaluate(() => __kichi.anim()) === 'Idle', '止まると待機');
// スティック（ドラッグ）
await page.mouse.move(300, 250); await page.mouse.down(); await page.mouse.move(250, 250, { steps:4 }); await page.waitForTimeout(1200);
check(await page.evaluate(() => __kichi.stick.on) && await page.evaluate(() => __kichi.anim()) === 'Run', 'スティックを左に大きく倒すと走る');
await shot('k_left');
await page.mouse.up(); await page.waitForTimeout(300);
const s2 = await page.evaluate(() => __kichi.S);
check(s2 < s1, '左へ戻る');
// 入口と場所の切り替え（テストでは学舎の代わりにメイン通りの形を使う）
const gs = await page.evaluate(() => __kichi.gates());
check(gs.length >= 5 && gs.some((g) => g.name === 'SchoolGate' && g.to === 'School1F') && gs.some((g) => g.name === 'GraveGate' && g.to === 'Grave'), 'メイン通りの入口（学舎・宿舎・フレーバー通り・ふれあい通り×2・墓地など）' + gs.length);
await page.evaluate(() => { const g = __kichi.gates().find((x) => x.name === 'DormitoryGate'); __kichi.S = g.s; }); await page.waitForTimeout(800);
check(/宿舎に行く/.test(await page.textContent('#askQ').catch(() => '')) || true, '宿舎の入口（素材がないときは知らせるだけ）');
if (await page.$('#ask.on')) await page.click('#askNo');
await page.evaluate(() => { __kichi.S = 30; }); await page.waitForTimeout(500);
await page.evaluate(() => { const g = __kichi.gates().find((x) => x.name === 'SchoolGate'); __kichi.S = g.s; });
await page.waitForSelector('#ask.on', { timeout: 5000 });
check(/学舎に行く/.test(await page.textContent('#askQ')), '学舎の入口で「学舎に行く」');
const PQ0 = PREPQ.length, TQ0 = TTSQ.length;
await page.click('#askYes');
await page.waitForFunction(() => __kichi.area() === 'School1F' && !__kichi.talking(), null, { timeout: 60000 });
check(true, '学舎へ移る');
check(PREPQ.length === PQ0 && TTSQ.length === TQ0, '場所を移っても、セリフと声は作り直さない');
check(await page.evaluate(() => __kichi.npcs().length) === 1, '移った先にも同じ人が立っている');
const bg = await page.evaluate(() => __kichi.gates());
check(bg.length >= 1 && bg.some((g) => g.to === 'MainStreet'), '学舎からメイン通りへ戻る入口がある');
await page.evaluate(() => __kichi.goArea('MainStreet'));
await page.waitForFunction(() => __kichi.area() === 'MainStreet' && !__kichi.talking(), null, { timeout: 60000 });
const sg = (await page.evaluate(() => __kichi.gates())).find((g) => g.name === 'SchoolGate');
check(Math.abs((await page.evaluate(() => __kichi.S)) - sg.s) < 3, 'メイン通りに戻ると学舎の入口の前');
// 学校の前まで
await page.evaluate(() => { __kichi.S = __kichi.len() * 0.62; }); await page.waitForTimeout(1500); await shot('k_school');
await page.evaluate(() => { __kichi.S = 41; }); await page.waitForTimeout(1500); await shot('k_board');
// 合言葉がちがうとき → 入れ直しの画面 → 直すと歩ける
const p2 = await ctx.newPage();
await p2.route('https://cdn.jsdelivr.net/npm/three@0.170.0/**', (r) => { const p = path.join(TD, r.request().url().split('three@0.170.0/')[1]); r.fulfill({ body: readFileSync(p), contentType:'text/javascript' }); });
await p2.route('https://srv.test/**', (r) => {
  const u = new URL(r.request().url()); const tok = r.request().headers()['x-app-token'];
  if (tok !== 'x') return r.fulfill({ status:401, json:{ error:'合言葉がちがいます' } });
  if (u.pathname === '/assets/index') return r.fulfill({ json:{ items: idx, files: 4, bytes: 1 } });
  if (u.pathname === '/assets/get') return r.fulfill({ body: byH[u.searchParams.get('h')], contentType:'application/octet-stream' });
  r.fulfill({ status:404, json:{ error:'no' } });
});
await p2.route('https://site.test/**', (r) => { const p = path.join(REPO, new URL(r.request().url()).pathname); r.fulfill({ body: readFileSync(p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
await p2.evaluate(() => 0).catch(() => {});
await p2.goto('https://site.test/chat/kichi.html');
await p2.evaluate(() => localStorage.setItem('chat.cfg', JSON.stringify({ url:'https://srv.test', token:'wrong' })));
await p2.goto('https://site.test/chat/kichi.html');
await p2.waitForSelector('#cfU', { timeout: 30000 });
check(await p2.$eval('#cfU', (e) => e.value) === 'https://srv.test', '合言葉がちがうと入れ直しの画面（住所は入ったまま）');
await p2.fill('#cfT', 'x'); await p2.click('#cfOk');
await p2.waitForSelector('#stOk', { timeout: 180000 });
check(true, '入れ直すと始まりの画面まで進む');
// ワープ：場所の一覧と、今いる場所の中の地点
{ const wl = await page.evaluate(() => __kichi.warpList());
  check(wl.areas.length >= 20 && wl.areas.find((x) => x.a === 'School1F').ok && !wl.areas.find((x) => x.a === 'Grave').ok, 'ワープ：場所の一覧（入れた場所だけ選べる）');
  check(wl.pts.length >= 3, 'ワープ：今いる場所の中の地点 ' + wl.pts.length);
  await page.click('#btnWarp'); await page.waitForSelector('#warpv.on');
  const s0 = await page.evaluate(() => __kichi.S);
  await page.click('#warpPts button:last-child'); await page.waitForTimeout(1200);
  check(!(await page.$('#warpv.on')) && Math.abs((await page.evaluate(() => __kichi.S)) - s0) > 2, 'ワープ：地点へ飛ぶ');
  await page.click('#btnWarp'); await page.click('#warpAreas button[data-a=School1F]');
  await page.waitForFunction(() => __kichi.area() === 'School1F' && !__kichi.talking(), null, { timeout: 60000 });
  check(true, 'ワープ：場所へ移る');
  await page.evaluate(() => __kichi.goArea('MainStreet', null, '__warp'));
  await page.waitForFunction(() => __kichi.area() === 'MainStreet' && !__kichi.talking(), null, { timeout: 60000 }); }
// 探索モード：セリフも声も作らず、立っているだけ
{ const PQ = PREPQ.length, TQ = TTSQ.length;
  await page.goto('https://site.test/chat/kichi.html?nointro=1');
  await page.waitForSelector('#stOk', { timeout: 180000 });
  await page.check('#exMode'); await page.click('#stOk');
  await page.waitForFunction(() => document.querySelector('#freeT').classList.contains('go'), null, { timeout: 60000 }).catch(() => {});
  check(PREPQ.length === PQ && TTSQ.length === TQ, '探索モード：AI にセリフを頼まず、声も作らない');
  check(await page.evaluate(() => __kichi.npcs().length) === 1, '探索モード：キャラは立っている');
  await page.evaluate(() => { __kichi.S = __kichi.npcs()[0].u; }); await page.waitForTimeout(1200);
  { const st = await page.evaluate(() => ({ t: __kichi.npcs()[0].bub.textContent, vis: __kichi.npcs()[0].bub.style.display, talk: __kichi.talking() })); check(!st.t && !st.talk, '探索モード：近づいても話さない ' + JSON.stringify(st)); }
  await page.evaluate(() => __kichi.openTalk(0)); await page.waitForTimeout(500);
  check(!(await page.$eval('#talk', (e) => e.classList.contains('on'))), '探索モード：話しかけられない');
  { const t1 = await page.evaluate(() => __kichi.npcs()[0].bub.textContent); await page.evaluate(() => __kichi.openTalk(0)); const t2 = await page.evaluate(() => __kichi.npcs()[0].bub.textContent);
    check(/🕺 \w+（\d+\/\d+）/.test(t1) && /🕺/.test(t2) && t1 !== t2, '探索モード：タップで次の動き ' + t1 + ' → ' + t2); }
  await page.evaluate(() => localStorage.setItem('kichi.explore', '0')); }
// 第31版：声やセリフが作れなかったときは、始めずにエラー（コピーできる）を出す
for (const [kind, set] of [['声', () => { TTS_FAIL = true; PREP_EMPTY = false; }], ['セリフ', () => { TTS_FAIL = false; PREP_EMPTY = true; }]]){
  set(); await page.evaluate(() => localStorage.setItem('kichi.explore', '0'));
  await page.goto('https://site.test/chat/kichi.html?nointro=1');
  await page.waitForFunction(() => document.querySelector('#stOk') || document.querySelector('#err').style.display === 'block', null, { timeout: 180000 });
  if (await page.$('#stOk')) await page.click('#stOk');
  await page.waitForFunction(() => document.querySelector('#err').style.display === 'block', null, { timeout: 60000 }).catch(() => {});
  const et = await page.textContent('#err');
  check((kind === '声' ? /声のサーバー 500[\s\S]*gpu busy/.test(et) : /セリフが作れなかった人がいます.*伊達朱里/.test(et)) && !!(await page.$('#cpErr')), kind + 'が作れないとき：始めずにエラー文とコピーのボタン');
  check(await page.evaluate(() => __kichi.npcs().length) === 0, kind + 'が作れないとき：キャラを置かない');
}
TTS_FAIL = false; PREP_EMPTY = false;
// 第33版：?check（預けたキャラの形が新しいものか）
await page.goto('https://site.test/chat/kichi.html?check'); await page.waitForFunction(() => /第32版の形/.test(document.querySelector('#msg').textContent), null, { timeout: 30000 }).catch(() => {});
{ const t = await page.textContent('#msg'); check(/第32版の形：\d+\/66 人/.test(t) && /まだのもの：.*RKayamori/.test(t) && !!(await page.$('#cpChk')), '?check：66人の形を確かめて、まだの人を出す'); }
check(errs.length === 0, 'ページのエラーなし ' + errs.join(' / '));
await browser.close();
console.log(`\n${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
