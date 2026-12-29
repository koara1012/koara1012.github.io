// 画面の確かめ（Playwright）。run-all には入らない。使い方：tests で node --no-warnings ui_hiduke.mjs
// 🧪 日付の演出テスト（chat/hiduke.html・LINE風 第157版 / 統合 第39回）
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(REPO + '/tests/');
const { chromium } = require('playwright');
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo' });
const page = await ctx.newPage();
page.on('pageerror', (e) => { fails++; console.log('PAGE ERROR', e.message); });
page.on('dialog', (d) => d.accept());
await page.route('https://app.test/**', (r) => { const p = new URL(r.request().url()).pathname; try { r.fulfill({ body: readFileSync(REPO + p), contentType: p.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); } catch (_) { r.fulfill({ status: 404, body: '' }); } });
const png = (c) => `(async () => { const cv = document.createElement('canvas'); cv.width = 32; cv.height = 18; const x = cv.getContext('2d'); x.fillStyle = '${c}'; x.fillRect(0, 0, 32, 18); const b = await new Promise((res) => cv.toBlob(res)); return new File([b], '${c.slice(1)}.png', { type: 'image/png' }); })()`;
{ const ix = readFileSync(REPO + '/chat/index.html', 'utf8'); const a = ix.indexOf('🎙 声づくりを開く'), b = ix.indexOf('href="./hiduke.html"'), c = ix.indexOf('この iPhone だけの設定'); ok(a > 0 && b > a && b < c, 'talk settings: 日付の演出テスト right below 声づくり'); }
// 立ち絵画面の素材（背景・一枚絵・音）を先に入れておく
await page.goto('https://app.test/chat/novel.html'); await page.waitForTimeout(400); await page.mouse.click(200, 200); await page.waitForTimeout(400);
ok(await page.evaluate(() => !$('#inTest')), 'novel: no button in 素材 (moved to the talk settings)');
await page.evaluate(async (src) => {
  const mk = eval(src[0]), mk2 = eval(src[1]);
  GLOBAL.bg = await putRec(await mk); await saveGlobal();
  INTRO_CFG.arts = [{ id: await putRec(await mk2), eyes: [] }];
  const sr = 8000, n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const w = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(8000 * Math.sin(i / 3)), true);
  INTRO_CFG.se = await putRec(new File([b], 'day.wav', { type: 'audio/wav' })); await introSave();
  localStorage.setItem('novel.introPick', JSON.stringify({ day: introDayStart(Date.now()), id: INTRO_CFG.arts[0].id }));
}, [png('#3a7'), png('#a37')]);
await page.goto('https://app.test/chat/hiduke.html'); await page.waitForFunction(() => window.__ready);
ok(await page.evaluate(() => /^第\d+版/.test($('#ver').textContent) && $('#verLog').children.length >= 1), 'version shown at the top');
ok(await page.evaluate(() => document.querySelectorAll('#slots input').length === 16), '16 slot name inputs');
ok(await page.evaluate(() => /ふだんの絵/.test($('#artV').textContent) && !!$('#artV img') && !!$('#bgV img')), 'defaults: today\'s art and the normal background');

// 入力して流す
await page.fill('#day', '1'); await page.selectOption('#wd', '月'); await page.fill('#time', '15:45');
await page.fill('#slots input[data-k="pm2"]', 'テスト帯'); await page.dispatchEvent('#slots input[data-k="pm2"]', 'change');
await page.evaluate(() => { const C = window.AudioContext; const o = C.prototype.createBufferSource; window.__se = 0; C.prototype.createBufferSource = function () { window.__se++; return o.call(this); }; });
await page.setViewportSize({ width: 844, height: 390 });
await page.click('#goBtn'); await page.waitForTimeout(600);
ok(await page.evaluate(() => $('#play').classList.contains('show') && $('#inA').classList.contains('on')), 'plays');
ok(await page.evaluate(() => { const it = [...document.querySelectorAll('#inArc .inDay')]; return it.length === 5 && it[0].style.display === 'none' && it[1].style.display === 'none' && it[2].style.display === 'none' && /01/.test(it[3].textContent) && /02/.test(it[4].textContent); }), 'Day 1: nothing before it');
ok(await page.evaluate(() => !document.querySelector('#inSkip') && !/タップで飛ばす/.test($('#play').textContent)), 'no 「タップで飛ばす」');
await page.mouse.click(400, 200); await page.waitForTimeout(800);
ok(await page.evaluate(() => $('#play').classList.contains('show')), 'tap does not stop it');
ok(await page.evaluate(() => window.__se >= 1), 'Day sound played');
await page.waitForTimeout(5800);
ok(await page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join('') === '1545'), 'clock stops at 15:45');
ok(await page.evaluate(() => { const pk = [...document.querySelectorAll('.inSl.pk')]; return pk.length === 1 && pk[0].textContent === 'テスト帯'; }), 'only the 15:45 slot is pink, with the renamed label');
ok(await page.evaluate(() => /url/.test($('#inBg').style.backgroundImage)), 'normal background used');
ok(await page.evaluate(() => $('#inDate .n').textContent === '01(月)'), 'Day 01(月)');
await page.waitForTimeout(900);
ok(await page.evaluate(() => !$('#black').classList.contains('on') && $('#play').classList.contains('show')), 'holds the stopped clock (~2秒) before blacking out');
await page.waitForTimeout(1700);
ok(await page.evaluate(() => $('#black').classList.contains('on') && $('#play').classList.contains('show')), 'blacks out');
await page.waitForTimeout(4600);
ok(await page.evaluate(() => !$('#play').classList.contains('show')), 'back to the form after ~3.5s');

// 画像を入れる・テンプレート
await page.setViewportSize({ width: 390, height: 844 });
const fileOf = async (c) => ({ name: c + '.png', mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(async (src) => { const f = await eval(src); return [...new Uint8Array(await f.arrayBuffer())]; }, png(c))) });
await page.click('#artPick'); await page.setInputFiles('#fImg', await fileOf('#f00')); await page.waitForTimeout(300);
await page.click('#eyePick'); await page.setInputFiles('#fImg', await fileOf('#00f')); await page.waitForTimeout(300);
await page.click('#bgPick'); await page.setInputFiles('#fImg', await fileOf('#888')); await page.waitForTimeout(300);
ok(await page.evaluate(() => T.cur.art && T.cur.eyes.length === 1 && T.cur.bg && document.querySelectorAll('#artV img').length === 2), 'own art + eye part + background');
await page.fill('#tplName', 'ひな1'); await page.click('#tplSave'); await page.waitForTimeout(200);
await page.fill('#day', '31'); await page.dispatchEvent('#day', 'change'); await page.click('#artDel'); await page.waitForTimeout(200);
ok(await page.evaluate(() => T.tpls.length === 1 && !T.cur.art && T.own.length === 3), 'template keeps its images');
await page.click('[data-load="0"]'); await page.waitForTimeout(300);
ok(await page.evaluate(() => $('#day').value === '1' && T.cur.art && T.cur.eyes.length === 1 && $('#slots input[data-k="pm2"]').value === 'テスト帯'), 'template loads everything');
await page.reload(); await page.waitForFunction(() => window.__ready);
ok(await page.evaluate(() => T.tpls.length === 1 && $('#time').value === '15:45' && !!$('#bgV img')), 'kept after reload');
await page.fill('#day', '31'); await page.dispatchEvent('#day', 'change');
await page.click('#goBtn'); await page.waitForTimeout(2600);
ok(await page.evaluate(() => /32/.test(document.querySelectorAll('#inArc .inDay')[4].textContent) && $('#inEyes div.on') && /url/.test($('#inArt').style.backgroundImage)), 'Day 31 → 32 next; own art with eyes');

// 第4版：Day の演出を飛ばして時間割から（4:00 で3秒止まる → 進む）。4:00 より前は次の日の未明まで
await page.waitForTimeout(8000);
await page.fill('#time', '02:30'); await page.check('#skipDay'); await page.dispatchEvent('#skipDay', 'change');
ok(await page.evaluate(() => T.cur.skipDay === true), 'skipDay saved');
await page.click('#goBtn'); await page.waitForTimeout(800);
ok(await page.evaluate(() => $('#inB').classList.contains('on') && !$('#inA').classList.contains('on')), 'skip: starts at the timetable');
ok(await page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join('') === '400'), 'skip: 4:00 at first');
await page.waitForTimeout(2300);
ok(await page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join('') === '400'), 'skip: still 4:00 (3秒止まる)');
await page.waitForTimeout(3600);
ok(await page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join('') === '230'), 'skip: runs to 2:30');
ok(await page.evaluate(() => { const pk = [...document.querySelectorAll('.inSl.pk')]; return pk.length === 1 && pk[0].textContent === '未明02'; }), 'skip: pink = next-day 未明02');
ok(await page.evaluate(() => !$('#black').classList.contains('on')), 'skip: holds 2秒');
await page.waitForTimeout(1700);
ok(await page.evaluate(() => $('#black').classList.contains('on')), 'skip: blacks out');

// 第5版：⏪ 振り返り（Day 23 → Day 18 の 19:43・セピア・Day のところは色なし）
await page.waitForTimeout(8000);
await page.uncheck('#skipDay'); await page.dispatchEvent('#skipDay', 'change');
await page.check('#rewind'); await page.dispatchEvent('#rewind', 'change');
ok(await page.evaluate(() => !$('#fromRow').hidden && !$('#rwBox').hidden && $('#dayLb').textContent === '戻る先 Day'), 'rewind: fields shown');
await page.fill('#fromDay', '10'); await page.fill('#day', '18'); await page.dispatchEvent('#day', 'change');
await page.click('#goBtn'); await page.waitForTimeout(400);
ok(await page.evaluate(() => !$('#play').classList.contains('show') && /今より前/.test($('#toast').textContent)), 'rewind: target must be earlier');
await page.fill('#fromDay', '23'); await page.dispatchEvent('#fromDay', 'change');
await page.fill('#time', '19:43'); await page.selectOption('#tone', 'sepia'); await page.dispatchEvent('#tone', 'change');
ok(await page.evaluate(() => T.cur.rewind && T.cur.fromDay === '23' && T.cur.tone === 'sepia' && !T.cur.toneDay), 'rewind settings saved');
await page.setViewportSize({ width: 844, height: 390 });
await page.evaluate(() => { const C = window.AudioContext; if (!C.prototype.__wrapped){ const o = C.prototype.createBufferSource; C.prototype.createBufferSource = function () { window.__se = (window.__se || 0) + 1; return o.call(this); }; C.prototype.__wrapped = true; } window.__se = window.__se || 0; });
const se0 = await page.evaluate(() => window.__se);
await page.click('#goBtn'); await page.waitForTimeout(600);
const big = () => page.evaluate(() => { const it = [...document.querySelectorAll('#inArc .inDay')]; const sc = (e) => +(/scale\(([\d.]+)\)/.exec(e.style.transform) || [0, 0])[1]; let m = null; for (const e of it) if (e.style.display !== 'none' && (!m || sc(e) > sc(m))) m = e; return m ? m.textContent.replace(/\D/g, '') : ''; });
ok(await big() === '23', 'starts with the current Day 23 big');
ok(await page.evaluate(() => $('#inA').style.filter === '' && /sepia/.test($('#inBgW').style.filter) && /sepia/.test($('#inClock').style.filter) && /sepia/.test($('#inDate').style.filter) && $('#inPanel').style.filter === '' && $('#inNow').style.filter === ''), 'sepia on the left only (Day part and timetable unchecked)');
await page.waitForTimeout(900);
ok(await page.evaluate(() => window.__se) === se0, 'no sound during the spin');
await page.waitForTimeout(1300);
ok(await big() === '18' && await page.evaluate(() => window.__se) === se0 + 1, 'stops at Day 18 big, sound once');
await page.waitForTimeout(5800);
ok(await page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join('') === '1943' && [...document.querySelectorAll('.inSl.pk')].map((e) => e.textContent).join() === '夜01' && $('#inDate .n').textContent.startsWith('18')), 'clock 0:00 → 19:43, pink 夜01, Day 18 in the box');
await page.waitForTimeout(6800);
await page.check('#toneDay'); await page.dispatchEvent('#toneDay', 'change'); await page.check('#toneTl'); await page.dispatchEvent('#toneTl', 'change'); await page.selectOption('#tone', 'mono'); await page.dispatchEvent('#tone', 'change');
await page.click('#goBtn'); await page.waitForTimeout(500);
ok(await page.evaluate(() => /grayscale/.test($('#inA').style.filter) && /grayscale/.test($('#inBgW').style.filter) && /grayscale/.test($('#inPanel').style.filter) && /grayscale/.test($('#inNow').style.filter)), 'mono everywhere when both checked');

// 第7版：時間割を逆に流す（今 2:10 → 戻る先 19:43。時計がさかのぼり、時間割は上から下へ。ピンクは2つ）
await page.waitForTimeout(9500);
await page.uncheck('#toneTl'); await page.dispatchEvent('#toneTl', 'change');
await page.check('#revTl'); await page.dispatchEvent('#revTl', 'change');
ok(await page.evaluate(() => !$('#fromTimeRow').hidden && /^\d\d:\d\d$/.test($('#fromTime').value)), 'reverse: current time field (defaults to now)');
await page.fill('#fromTime', '02:10'); await page.dispatchEvent('#fromTime', 'change');
await page.click('#goBtn');
const tlY = () => page.evaluate(() => +(/translateY\(([-\d.]+)px\)/.exec($('#inTl').style.transform) || [0, 0])[1]);
const clk = () => page.evaluate(() => [...$('#inClock').children].map((e) => e.textContent).join(''));
await page.waitForTimeout(4700);
ok(await clk() === '210', 'reverse: clock starts at 2:10');
const y1 = await tlY();
await page.waitForTimeout(1500);
const c2 = await clk(), y2 = await tlY();
ok(+c2 < 2400 && +c2 > 1943 && y2 > y1, 'reverse: clock goes back past midnight, timetable moves top → down');
await page.waitForTimeout(1800);
ok(await clk() === '1943', 'reverse: stops at 19:43');
ok(await page.evaluate(() => [...document.querySelectorAll('.inSl.pk')].map((e) => e.textContent).sort().join()) === ['未明02', '夜01'].sort().join(), 'reverse: pink = now (未明02) and target (夜01) only');
await page.click('[data-del="0"]', { force: true }).catch(() => {});
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
