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
const files = { 'kichi/MainStreet.glb':'field_w.glb', 'kichi/route_MainStreet.json':'route.json', 'kichi/char_RKayamori.glb':'kayamori_w.glb', 'kichi/char_ADate.glb':'date_w.glb' };
const byH = {}, idx = {};
for (const [id, f] of Object.entries(files)) { const b = readFileSync(path.join(KD, f)); const h = createHash('sha256').update(b).digest('hex'); byH[h] = b; idx[id] = { h, name:f, size:b.length }; }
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
  r.fulfill({ status:404, json:{ error:'no' } });
});
await page.route('https://site.test/**', (r) => { const p = path.join(REPO, new URL(r.request().url()).pathname); r.fulfill({ body: readFileSync(p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); });
await page.addInitScript(() => localStorage.setItem('chat.cfg', JSON.stringify({ url:'https://srv.test', token:'x' })));
const t = process.env.KT || '';
const INTRO = !!process.env.KINTRO;
await page.goto('https://site.test/chat/kichi.html?' + (t ? 't=' + t + '&' : '') + (INTRO ? '' : 'nointro=1'));
await page.waitForFunction(() => document.querySelector('#stOk') || document.querySelector('#err').style.display === 'block', null, { timeout: 180000 });
check(/この日を【.+】からプレイしますか/.test(await page.textContent('#msg')), '始まりに「この日を〜からプレイしますか？」');
if (await page.$('#stOk')) await page.click('#stOk');
if (INTRO){
  await page.waitForTimeout(1500); check(await page.$eval('#intro', (e) => e.classList.contains('show')), '日付の演出が出る');
  check(/Day/.test(await page.textContent('#inArc')), 'Day の弧');
  await page.waitForTimeout(4500); await page.screenshot({ path:(OUT || '/tmp') + '/k_intro.png' });
  await page.waitForFunction(() => !document.querySelector('#intro').classList.contains('show'), null, { timeout: 15000 });
  check(true, '演出が終わって基地へ');
}
check(await page.waitForFunction(() => document.querySelector('#freeT').classList.contains('go'), null, { timeout: 5000 }).then(() => true, () => false), 'FREE TIME が出る');
const err = await page.$eval('#err', (e) => e.style.display === 'block' ? e.textContent : '');
check(!err, '読み込みでエラーが出ない ' + err.slice(0, 300));
check(/第[0-9]+版/.test(await page.textContent('#ver')), '一番上に第〜版が出る');
const s0 = await page.evaluate(() => __kichi.S);
check(await page.evaluate(() => document.querySelector('#panel').style.display === 'none'), 'パネルが閉じる');
const shot = async (n) => { if (OUT) writeFileSync(path.join(OUT, n + '.png'), await page.screenshot()); };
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
// 学校の前まで
await page.evaluate(() => { __kichi.S = __kichi.len() * 0.62; }); await page.waitForTimeout(1500); await shot('k_school');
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
check(errs.length === 0, 'ページのエラーなし ' + errs.join(' / '));
await browser.close();
console.log(`\n${ok} OK / ${ng} NG`);
process.exit(ng ? 1 : 0);
