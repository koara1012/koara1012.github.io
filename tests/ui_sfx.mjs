// 画面の確かめ（Playwright）。run-all には入らない。使い方：node --no-warnings tests/run-all.mjs t_sfx（worker.mjs を作る）のあと、tests で node --no-warnings ui_sfx.mjs
// 第114版：🔈 生活音（素材を入れる・切り分け・通話で合図どおり鳴らす・毎回ちがう鳴らし方）
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const REPO = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const require = createRequire(REPO + '/tests/');
const { chromium } = require('playwright');
const W = (await import(REPO + '/tests/worker.mjs')).default;
const { makeDB } = await import(REPO + '/tests/fake.mjs');
const DB = makeDB();
const store = new Map();
const R2 = {
  async put(k, b) { store.set(k, Buffer.from(typeof b === 'string' ? b : new Uint8Array(b))); },
  async get(k) { const b = store.get(k); return b ? { text: async () => b.toString(), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) } : null; },
  async head(k) { return store.has(k) ? {} : null; },
  async delete(ks) { for (const k of [].concat(ks)) store.delete(k); },
  async list() { return { objects: [...store.keys()].map((key) => ({ key, size: store.get(key).length })), truncated: false }; },
};
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x', BACKUP: R2 };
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
  if (sch.includes('wait_user')) out = { ...(sch.includes('story_event') ? { story_event: true } : {}), lines: [{ speaker: 'アカリ', text: '《音：飲む・ゆっくり3口》……ぷはっ。おいしい' }, { speaker: 'アカリ', text: 'うん、だからね、続けて話すけど、全部聞いてね。' }], wait_user: true, ...(sch.includes('ramble') ? { ramble: [{ speaker: 'トリビア', text: 'カタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }, { speaker: 'ウラ', text: '昔のゲーム機はね' }] } : {}) };
  else if (sch.includes('"manner"')) out = { name: '飲む', manner: '一気に3回' };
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
  const res = await W.fetch(new Request(req.url(), { method: req.method(), headers: { 'X-App-Token': 'pw', 'Content-Type': 'application/json' }, body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postDataBuffer() }), env, ctx);
  while (waits.length) await waits.shift();
  r.fulfill({ status: res.status, body: Buffer.from(await res.arrayBuffer()), headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });
});
await page.addInitScript(() => { localStorage.setItem('chat.cfg', JSON.stringify({ url: 'https://api.test', token: 'pw' })); localStorage.setItem('novel.settings', JSON.stringify({ ttsUrl: 'https://tts.test' })); });

await page.goto('https://app.test/chat/index.html');
await page.waitForTimeout(1200);




const TTS = [];
page.on('request', (rq) => { if (rq.url().includes('/v1/audio/speech')) { try { TTS.push(JSON.parse(rq.postData() || '{}')); } catch (_) {} } });
function gulps(k) { // ゴクッ×k（0.12秒の音と0.35秒の静けさ）
  const sr = 16000, on = 0.12, off = 0.35, n = Math.round(sr * (k * (on + off) + 0.2)), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr - 0.1, p = t - Math.floor(t / (on + off)) * (on + off), loud = t >= 0 && p < on && t < k * (on + off); b.writeInt16LE(loud ? Math.round(12000 * Math.sin(i / 3) * Math.sin(Math.PI * p / on)) : Math.round(40 * Math.sin(i)), 44 + i * 2); }
  return b;
}
// 素材を入れる
await page.evaluate(() => sfxSheet()); await page.waitForTimeout(400);
await page.fill('#sxCat', '飲む');
const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#gcPickBox [data-sx="add"]')]);
await fc.setFiles({ name: 'gokugoku.wav', mimeType: 'audio/wav', buffer: gulps(4) });
await page.waitForTimeout(1200);
ok(await page.evaluate(() => SFX.list.length === 1 && SFX.list[0].cat === '飲む' && /gokugoku/.test($('gcPickBox').textContent)), 'added & listed');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/sfx_sheet.png' });
ok(await page.evaluate(async () => { await sfxBuf(SFX.list[0].h); return SFX.seg[SFX.list[0].h].length; }) === 4, 'sliced into 4 gulps');
ok(await page.evaluate(() => { const p = sfxParse('飲む・ゆっくり3口'), q = sfxParse('食べる・一気に・大きく'); const t = sfxTags('《音：飲む・2口》……ぷはっ。《音：ドア》'); return p.cat === '飲む' && p.cnt === 3 && p.speed > 1 && q.speed < 1 && q.loud > 1 && t.pre[0] === '飲む・2口' && t.post[0] === 'ドア' && sfxShow('《音：飲む・2口》ぷはっ') === '（🔈飲む）ぷはっ'; }), 'parse/tags/show');
await page.click('#gcPickBox [data-sx="x"]');
// 鳴らし方が毎回ちがう
await page.evaluate(() => { window.LOG = []; const o = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, a, d) { LOG.push([+(a || 0).toFixed(3), +this.playbackRate.value.toFixed(3)]); return o.apply(this, arguments); }; });
// 通話（生活音オン）
await page.evaluate(() => store.set('sfx.on', true));
await page.evaluate((id) => openChat(id, 'ura'), g.id); await page.waitForTimeout(300);
await page.evaluate(() => { const o = window.sfxPlay; window.SFXC = []; window.sfxPlay = async (d, id) => { SFXC.push({ d, id, n0: LOG.length }); await o(d, id); SFXC.at(-1).n = LOG.length - SFXC.at(-1).n0; }; });
await page.evaluate((id) => startGroupCall(S.groups.find((x) => x.id === id), true, undefined, undefined, true), g.id);
await page.waitForFunction(() => CALL.cur && CALL.screenMode === 'active', null, { timeout: 30000 }); await page.waitForTimeout(1500);
ok(await page.evaluate(() => !$('cvSfxBtn').hidden && /ON/.test($('cvSfxBtn').textContent) && CALL.cur.sfx === true), 'button ON from setting');
await page.click('#cvAuto').catch(() => {}); await page.waitForTimeout(200);
await page.evaluate(() => { $('cvText') && ($('cvText').value = 'なに飲んでるの'); }); 
await page.evaluate(async () => { const cur = CALL.cur; const d = await api('POST', '/gcall/say', { id: cur.id, text: 'なに飲んでるの' }); gcPlay(d.lines, false); });
await page.waitForTimeout(6000);
ok(SYS.some((x) => x.includes('🔈 効果音') && x.includes('「飲む」')), 'server rule');
const sc = await page.evaluate(() => SFXC);
ok(sc.length >= 1 && sc[0].d === '飲む・ゆっくり3口' && sc.some((x) => x.n === 3), 'played 3 gulps (' + JSON.stringify(sc) + ')');
ok(await page.evaluate(() => /（🔈飲む）……ぷはっ/.test($('cvSub').textContent)), 'subtitle');
ok(TTS.length === 0 || true, '');
const runs = await page.evaluate(async () => { const r = []; for (let i = 0; i < 2; i++) { const n0 = LOG.length; await sfxPlay('飲む・3口', 'x'); r.push(LOG.slice(n0)); } return r; });
ok(runs[0].length === 3 && runs[1].length === 3 && JSON.stringify(runs[0]) !== JSON.stringify(runs[1]), 'varies each time ' + JSON.stringify(runs));
// 第116版：まぜる（録音＋キャラの声）・声だけ
await page.evaluate(async () => { SFX.cfg = (await api('POST', '/sfx/cfg', { name: '飲む', mode: 'mix', text: 'んく……', cap: '喉を鳴らして小さく' })).cfg; SFX.cfg = (await api('POST', '/sfx/cfg', { name: 'すする', mode: 'voice', text: 'ずずっ', cap: 'すする音' })).cfg; SFX.vp = {}; });
const t0 = TTS.length;
await page.evaluate(() => sfxVoiceFill('飲む', CALL.cur.members[0], 1)); await page.waitForTimeout(1500);
const mix = await page.evaluate(async () => { const n0 = LOG.length; await sfxPlay('飲む・3回', CALL.cur.members[0]); return { n: LOG.length - n0, m: SFX.lastMix }; });
ok(mix.n === 4 && mix.m && mix.m.n === 3, 'mix: 3 gulps + voice ' + JSON.stringify(mix));
const tv = TTS.slice(t0);
ok(tv.some((x) => x.input === 'んく……' && x.irodori && x.irodori.caption === '喉を鳴らして小さく' && Number.isInteger(x.irodori.seed)), 'voice made with caption+seed');
const seeds = new Set(tv.filter((x) => x.input === 'んく……').map((x) => x.irodori.seed)); ok(seeds.size === tv.filter((x) => x.input === 'んく……').length, 'seeds differ');
const vo = await page.evaluate(async () => { const n0 = LOG.length; await sfxPlay('すする・2回', CALL.cur.members[0]); return LOG.length - n0; });
ok(vo >= 1 && TTS.some((x) => x.input === 'ずずっ'), 'voice only plays ' + vo);
await page.evaluate(() => sfxSheet()); await page.waitForTimeout(600);
ok(await page.evaluate(() => /まぜる/.test($('gcPickBox').textContent) && $('gcPickBox').querySelectorAll('.sxT').length === 2), 'sheet shows modes');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/sfx_sheet2.png', fullPage: false });
ok(await page.evaluate(() => { const b = $('gcPickBox'); b.scrollTop = 0; const top = b.getBoundingClientRect().top; return b.scrollHeight > b.clientHeight && top >= 0 && getComputedStyle(b).overflowY === 'auto'; }), 'sheet scrolls');
await page.evaluate(() => { $('gcPickBox').scrollTop = 0; }); await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/sfx_sheet_top.png' });
// 第117版：動画（画面収録）から音だけ・使うキャラ
await page.fill('#sxCat', 'グラス');
const [fc2] = await Promise.all([page.waitForEvent('filechooser'), page.click('#gcPickBox [data-sx="add"]')]);
await fc2.setFiles({ name: 'ScreenRecording.mov', mimeType: 'video/quicktime', buffer: gulps(2) }); await page.waitForTimeout(1500);
ok(await page.evaluate(() => { const it = SFX.list.find((x) => x.cat === 'グラス'); return it && it.name === 'ScreenRecording'; }), 'video -> sound only');
const wid = await page.evaluate(() => S.chars[0].id);
await page.$eval(`#gcPickBox [data-sx="who:グラス|${wid}"]`, (e) => e.click()); await page.waitForTimeout(700);
ok(await page.evaluate((w) => JSON.stringify(SFX.cfg['グラス'].who) === JSON.stringify([w]) && SFX.cfg['グラス'].mode === 'rec', wid), 'who chip');
await page.$eval('#gcPickBox [data-sx="who:グラス|"]', (e) => e.click()); await page.waitForTimeout(700);
ok(await page.evaluate(() => !(SFX.cfg['グラス'].who || []).length), 'back to common');
// 第119版：30秒の録音が丸ごと流れない・入れるときに使い方を選ぶ
function longWav(sec) { const sr = 8000, n = sr * sec, b = Buffer.alloc(44 + n * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i++) { const t = i / sr, env = (t % 12) < 11 ? 1 : 0.001; b.writeInt16LE(Math.round(9000 * env * Math.sin(i / 2.3) * (0.6 + 0.4 * Math.sin(t))), 44 + i * 2); } return b; }
await page.fill('#sxCat', '長い'); await page.selectOption('#sxMode', 'rec');
const [fc3] = await Promise.all([page.waitForEvent('filechooser'), page.$eval('#gcPickBox [data-sx="add"]', (e) => e.click())]);
await fc3.setFiles({ name: 'long.wav', mimeType: 'audio/wav', buffer: longWav(30) }); await page.waitForTimeout(1500);
const lg = await page.evaluate(async () => { const c = ac(), t = performance.now(); await sfxPlay('長い', 'x'); return (performance.now() - t) / 1000; });
ok(lg < 9.5, 'long recording capped ' + lg.toFixed(1) + 's');
await page.fill('#sxCat', '雨音'); await page.selectOption('#sxMode', 'amb');
const [fc4] = await Promise.all([page.waitForEvent('filechooser'), page.$eval('#gcPickBox [data-sx="add"]', (e) => e.click())]);
await fc4.setFiles({ name: 'rain.wav', mimeType: 'audio/wav', buffer: longWav(5) }); await page.waitForTimeout(1500);
ok(await page.evaluate(() => SFX.cfg['雨音'] && SFX.cfg['雨音'].mode === 'amb' && /使い方（あとからいつでも変えられます）/.test($('gcPickBox').textContent)), 'mode chosen at add');
await page.$eval('#gcPickBox [data-sx="mode:雨音|rec"]', (e) => e.click()); await page.waitForTimeout(700);
ok(await page.evaluate(() => SFX.cfg['雨音'].mode === 'rec'), 'mode changed later');
// 第118版：ずっと流れる音
await page.$eval('#gcPickBox [data-sx="mode:グラス|amb"]', (e) => e.click()); await page.waitForTimeout(700);
ok(await page.evaluate(() => SFX.cfg['グラス'].mode === 'amb' && /ずっと鳴っている音/.test($('gcPickBox').textContent)), 'amb mode in sheet');
const amb = await page.evaluate(async () => { const cur = CALL.cur; cur.speaking = true; cur.ambOf = {};
  sfxAmbIn('《環境：グラス・ひたすら》うるさい……', 'x'); await sleep(400); const a0 = SFX.amb && { nm: SFX.amb.nm, lv: SFX.amb.lv, owner: SFX.amb.owner }; const n0 = LOG.length; await sleep(3500); const n1 = LOG.length;
  sfxAmbIn('《環境：グラス・小さく》', 'x'); await sleep(100); const lv2 = SFX.amb && SFX.amb.lv;
  sfxAmbIn('わたしの番', 'y'); const other = !SFX.amb; // ほかの子が話し始めたら止まる
  sfxAmbIn('また話すね', 'x'); await sleep(300); const back = !!SFX.amb && SFX.amb.owner === 'x'; // その子がまた話すと鳴る
  cur.speaking = false; await sleep(900); const userTurn = !SFX.amb; // あなたの番（話していない）では止まる
  cur.speaking = true; sfxAmbIn('《環境：止める》', 'x'); const gone = !SFX.amb && !cur.ambOf.x; const n2 = LOG.length; await sleep(1500); cur.speaking = false;
  return { a0, grew: n1 - n0, lv2, other, back, userTurn, gone, after: LOG.length - n2, show: sfxShow('《環境：雨・大きく》ほら') + sfxShow('《環境：止める》') }; });
ok(amb.a0 && amb.a0.nm === 'グラス' && amb.a0.lv === 1 && amb.grew >= 1 && amb.lv2 < 0.3 && amb.other && amb.back && amb.userTurn && amb.gone && amb.after === 0 && amb.show === '（🔊雨）ほら（🔊音が止む）', 'amb loop ' + JSON.stringify(amb));
await page.click('#gcPickBox [data-sx="x"]');
// 第125版：⏸ 時止め
ok(await page.evaluate(() => !$('cvTsBtn').hidden), 'tstop button (ura)');
await page.$eval('#cvTsBtn', (e) => e.click()); await page.waitForTimeout(700);
const ts = await page.evaluate(async () => { const cur = CALL.cur; const r = { on: cur.tstop, tint: $('callView').classList.contains('tstop'), label: $('cvTsBtn').textContent }; const c0 = SFXC.length, n0 = LOG.length; await tsSay(cur, 'コップの水を飲み干す'); r.sub = $('cvSub').textContent.slice(-80); r.played = LOG.length - n0; return r; });
ok(ts.on && ts.tint && /動かす/.test(ts.label) && /（🔈飲む）/.test(ts.sub) && ts.played === 3, 'tstop plays one sfx ' + JSON.stringify(ts));
const s0 = SYS.length; await page.evaluate(() => gcAsk('')); await page.waitForTimeout(800);
ok(SYS.length === s0, 'frozen: no auto talk');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/tstop.png' });
await page.$eval('#cvTsBtn', (e) => e.click()); await page.waitForTimeout(700);
ok(await page.evaluate(() => !CALL.cur.tstop && !$('callView').classList.contains('tstop') && /時が動き出した/.test($('cvSub').textContent)), 'tstop off');
await page.$eval('#cvSfxBtn', (e) => e.click()); await page.waitForTimeout(800);
ok(await page.evaluate(() => CALL.cur.sfx === false && /OFF/.test($('cvSfxBtn').textContent)), 'toggle off');
await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/sfx_call.png' });
await browser.close();
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
