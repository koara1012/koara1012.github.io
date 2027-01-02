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
const AR = process.env.AREA_DIR || '/tmp/ar';
const files = { 'kichi/MainStreet.glb':'field_w.glb', 'kichi/route_MainStreet.json':'route.json', 'kichi/char_RKayamori.glb':'kayamori_w.glb', 'kichi/char_ADate.glb':'date_w.glb', 'kichi/extra_noon.glb':'x_noon_w.glb', 'kichi/extra_evening.glb':'x_evening_w.glb', 'kichi/extra_night.glb':'x_night_w.glb', 'kichi/field_School1F.glb':'field_w.glb', 'kichi/route_School1F.json':'route.json' };
const byH = {}, idx = {};
for (const a of (process.env.AREAS || 'School1F,Dormitory1F,ShoppingStreet,FriendStreet').split(',')){ if (!existsSync(path.join(AR, a, 'field_w.glb'))) continue; files['kichi/field_' + a + '.glb'] = path.join(AR, a, 'field_w.glb'); files['kichi/route_' + a + '.json'] = path.join(AR, 'route_' + a + '.json'); for (const sl of ['noon','evening','night']) if (existsSync(path.join(AR, a, 'x_' + sl + '_w.glb'))) files['kichi/extra_' + a + '_' + sl + '.glb'] = path.join(AR, a, 'x_' + sl + '_w.glb'); }
if (process.env.MOB_DIR){ const fs0 = await import('node:fs'); for (const f of fs0.readdirSync(process.env.MOB_DIR)){ const m = /^(.+)_w\.glb$/.exec(f); if (m) files['kichi/mob_' + m[1] + '.glb'] = path.join(process.env.MOB_DIR, f); if (/^mobs_.+\.json$/.test(f)) files['kichi/' + f] = path.join(process.env.MOB_DIR, f); } }
for (const [id, f] of Object.entries(files)) { const b = readFileSync(path.isAbsolute(f) ? f : path.join(KD, f)); const h = createHash('sha256').update(b).digest('hex'); byH[h] = b; idx[id] = { h, name:f, size:b.length }; }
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
  if (u.pathname === '/kichi/prep'){ const b = JSON.parse(r.request().postData()); PREPQ.push(b); return r.fulfill({ json:{ npcs:{ a1:{ pass:['……おはようございます','いい天気ですね','あ、どうも'], greet:'……あ', talk1:['今日も、がんばりましょう……'], title:'朝の散歩', light:['少し、お話しませんか？'] } } } }); }
  if (u.pathname === '/kichi/talk'){ TALKQ.push(JSON.parse(r.request().postData())); return r.fulfill({ json:{ lines:['……そう、なんですね'], choices: TALKQ.length === 1 ? ['うん','どうして？'] : [], end: TALKQ.length >= 2 } }); }
  r.fulfill({ status:404, json:{ error:'no' } });
});
await page.route('https://tts.test/**', (r) => { TTSQ.push(1); r.fulfill({ body: WAV, contentType:'audio/wav' }); });
await page.route('https://site.test/**', (r) => { const p = path.join(REPO, new URL(r.request().url()).pathname); r.fulfill({ body: readFileSync(p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
await page.addInitScript(() => localStorage.setItem('chat.cfg', JSON.stringify({ url:'https://srv.test', token:'x' })));
if (process.env.MODE3D) await page.addInitScript(() => { localStorage.setItem('kichi.mode', '3d'); localStorage.setItem('lab.kichi.mode', '3d'); });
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

const SLOTS = (process.env.SLOTS || 'noon,night').split(',');
for (const sl of SLOTS){
  await page.goto('https://site.test/chat/kichi.html?t=' + sl + '&nointro=1');
  await page.waitForFunction(() => document.querySelector('#stOk') || document.querySelector('#err').style.display === 'block', null, { timeout: 180000 });
  if (await page.$('#stOk')) await page.click('#stOk');
  await page.waitForFunction(() => document.querySelector('#freeT').classList.contains('go'), null, { timeout: 120000 }).catch(() => {});
  if (process.env.ONPATH){ const [a0, a1, r] = process.env.ONPATH.split(',').map(Number); console.log('ONPATH', JSON.stringify(await page.evaluate(([a0, a1, r]) => __kichi.onPath(a0, a1, r), [a0, a1, r]))); }
  if (process.env.LINK3D){
    console.log('GEOS', JSON.stringify(await page.evaluate(() => __kichi.geos())), 'area', await page.evaluate(() => __kichi.area()));
    const pts = JSON.parse(process.env.LINK3D);
    for (const [i, p] of pts.entries()){ await page.evaluate((p) => { __kichi.setP3(p[0], p[1], p[2]); if (p[3] != null) __kichi.setYaw(p[3]); }, p); await page.waitForTimeout(1800); await shot('L3_' + i); console.log('L3', i, await page.evaluate(() => __kichi.area()), JSON.stringify(await page.evaluate(() => __kichi.p3()))); }
  }
  if (process.env.WALK3D){
    const p0 = await page.evaluate(() => __kichi.p3()); console.log('P3 start', JSON.stringify(p0));
    await shot('W3_start');
    await page.evaluate(() => __kichi.key('w', true)); await page.waitForTimeout(3000); await page.evaluate(() => __kichi.key('w', false));
    const p1 = await page.evaluate(() => __kichi.p3()); console.log('P3 after forward', JSON.stringify(p1)); await shot('W3_fwd');
    await page.evaluate(() => __kichi.key('d', true)); await page.waitForTimeout(2500); await page.evaluate(() => __kichi.key('d', false));
    const p2 = await page.evaluate(() => __kichi.p3()); console.log('P3 after right', JSON.stringify(p2)); await shot('W3_right');
    for (const [i, y] of [[1, 0], [2, 1.57], [3, 3.14], [4, -1.57]].entries ? [[1, 0], [2, 1.57], [3, 3.14], [4, -1.57]] : []){ await page.evaluate((y) => __kichi.setYaw(y), y); await page.waitForTimeout(1200); await shot('W3_yaw' + i); }
  }
  if (process.env.MS){ for (const gn of process.env.MS.split(',')){ const g = (await page.evaluate(() => __kichi.gates())).find((x) => x.name === gn); const off = g ? 0 : 0; const s = g ? g.s : +gn; await page.evaluate((s) => { __kichi.S = s; }, s + 3); await page.waitForTimeout(2000); await shot('MS_' + sl + '_' + gn); console.log('CAM', gn, JSON.stringify(await page.evaluate(() => __kichi.camDir()))); if (process.env.PTS) console.log('PICK', JSON.stringify(await page.evaluate((pts) => pts.map(([x,y]) => [x,y,__kichi.pick(x,y,true)]), JSON.parse(process.env.PTS)))); } }
  for (const a of (process.env.AREAS || 'School1F,Dormitory1F,ShoppingStreet,FriendStreet').split(',').filter(Boolean)){
    const g = (await page.evaluate(() => __kichi.gates())).find((x) => x.to === a);
    await page.evaluate(([a, v]) => __kichi.goArea(a, v, v ? undefined : '__warp'), [a, g && g.name]);
    await page.waitForFunction((a) => __kichi.area() === a && !__kichi.talking(), a, { timeout: 120000 });
    await page.waitForTimeout(2500);
    const info = await page.evaluate(() => ({ S: __kichi.S, len: __kichi.len(), gates: __kichi.gates() }));
    console.log(sl, a, JSON.stringify(info).slice(0, 300));
    await shot(a + '_' + sl + '_0');
    if (process.env.PICKGATE){ const g2 = (await page.evaluate(() => __kichi.gates())).find((x) => x.name === process.env.PICKGATE); if (g2){ await page.evaluate((s) => { __kichi.S = s; }, g2.s + (+process.env.PICKOFF || 0)); await page.waitForTimeout(1500); await shot(a + '_' + sl + '_gate'); console.log('PICK', JSON.stringify(await page.evaluate((pts) => pts.map(([x,y]) => [x,y,__kichi.pick(x,y,true)]), process.env.PTS ? JSON.parse(process.env.PTS) : [[0,0],[0,0.3],[0,-0.3],[0.15,0.1],[-0.15,0.1],[0.3,0.2],[0,0.6]]), null, 0)); } }
    if (process.env.MOB_DIR){ const ms = await page.evaluate(() => __kichi.mobs()); console.log('MOBS', a, ms.length, 'on', ms.filter((x) => x.on).length, 'walk', ms.filter((x) => x.walk).length); }
    if (process.env.P3PTS){ for (const [i, p] of JSON.parse(process.env.P3PTS).entries()){ await page.evaluate((p) => { __kichi.setP3(p[0], p[1], p[2]); __kichi.setYaw(p[3]); }, p); await page.waitForTimeout(1500); await shot(a + '_P3_' + i); } }
    if (process.env.OBJ){ for (const r of await page.evaluate((re) => __kichi.objInfo(re), process.env.OBJ)) console.log('OB', JSON.stringify(r)); }
    if (process.env.GDUMP){ for (const r of await page.evaluate((n) => __kichi.gdump(n), +process.env.GDUMP)) console.log('GD', JSON.stringify(r)); }
    for (const f of [0.3, 0.6, 0.9]){ await page.evaluate((f) => { __kichi.S = __kichi.len() * f; }, f); await page.waitForTimeout(1500); await shot(a + '_' + sl + '_' + f); if (process.env.PICK) console.log(a, f, JSON.stringify(await page.evaluate(() => [[0.5,0],[0.8,0],[-0.5,0],[0.6,-0.5]].map(([x,y]) => __kichi.pick(x,y)))).slice(0, 900)); }
    const err = await page.$eval('#err', (e) => e.style.display === 'block' ? e.textContent : '');
    if (err) console.log('ERR', err.slice(0, 300));
    await page.evaluate(([v]) => __kichi.goArea('MainStreet', v), [null]);
    await page.waitForFunction(() => __kichi.area() === 'MainStreet' && !__kichi.talking(), null, { timeout: 120000 });
  }
}
console.log('errs', errs.slice(0, 5));
await browser.close();
