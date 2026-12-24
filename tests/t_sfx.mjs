// 第114版：通話の🔈 生活音（素材の出し入れ・オン・オフ・合図のルール）
import W from './worker.mjs';
import { makeDB } from './fake.mjs';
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
const flush = async () => { while (waits.length) await waits.shift(); };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); const d = await r.json(); await flush(); if (!r.ok) throw Object.assign(new Error(p + ' ' + JSON.stringify(d)), { status: r.status }); return d; };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const ai = []; const GS = { secret: '', info: '' }; const gx = (sch) => (sch.includes('game_secret') ? { game_secret: GS.secret, game_info: GS.info } : {}); const N = { n: 1 }; const SE = { v: true }; const G = { lines: [{ speaker: 'アカリ', text: 'ねえ、聞いてる？' }, { speaker: 'ウラ', text: 'うん、聞いてるよ。' }], ramble: [{ speaker: 'トリビア', text: 'ところでカタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }] };
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text, sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  const user = grok ? body.messages.slice(1).map((x) => typeof x.content === 'string' ? x.content : '').join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('|')).join('\n');
  const img = JSON.stringify(grok ? body.messages : body.contents).match(/"type":"image_url"|inlineData/g) || [];
  ai.push({ sys, sch, user, grok, imgs: img.length, raw: grok ? JSON.stringify(body.messages) : JSON.stringify(body.contents) });
  let out;
  if (sch.includes('wait_user')) out = { lines: G.lines, wait_user: false, ...gx(sch), ...(sch.includes('story_event') ? { story_event: SE.v } : {}), ...(sch.includes('photo_desc') ? { photo_desc: '猫の寝顔' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('ramble') ? { ramble: G.ramble } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['次はタコの心臓の話なんだけど', '三つあるんだよ'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('leave_voicemail')) out = { leave_voicemail: false, voicemail: '', send_line: false, line: '' };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"texts"') && !sch.includes('"hangup"')) out = { texts: ['おはよ。昨日、先に寝ちゃったね', '寝息、聞こえてて安心した'] };
  else if (sch.includes('"hangup"')) out = { messages: N.m || Array.from({ length: N.n }, (_, i) => `言葉${i + 1}。`), hangup: false, ...gx(sch), ...(sch.includes('photo_desc') ? { photo_desc: '夕焼けの海' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('"wake"') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りしながら話した。' };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
await call('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await call('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表の設定', uraCharPrompt: '裏の設定', voice: 'akari' } })).char;
const u = (await call('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
await call('POST', '/send', { charId: a.id, text: 'こんにちは' }); await call('POST', '/reply', { charId: a.id });




const hang = () => ai.filter((x) => x.sch.includes('"hangup"')).at(-1);
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
const hex = async (ab) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', ab))].map((x) => x.toString(16).padStart(2, '0')).join('');
const put = async (cat, ab, name = 'gulp') => { const r = await W.fetch(new Request(`https://w/sfx/add?cat=${encodeURIComponent(cat)}&h=${await hex(ab)}&name=${name}`, { method: 'POST', headers: { 'X-App-Token': 'pw' }, body: ab }), env, ctx); return { st: r.status, d: await r.json() }; };
const ab = new Uint8Array([1, 2, 3, 4, 5, 6]).buffer;
let x = await put('飲む', ab), x2;
ok(x.st === 200 && x.d.item.cat === '飲む' && x.d.item.size === 6, 'add');
ok((await put('《》', ab)).st === 400, 'empty name');
x2 = await put('ため 息', new Uint8Array([7, 7]).buffer, 'sigh');
ok(x2.st === 200 && x2.d.item.cat === 'ため息', 'free name (cleaned)');
const bad = await W.fetch(new Request(`https://w/sfx/add?cat=${encodeURIComponent('食べる')}&h=${'0'.repeat(64)}`, { method: 'POST', headers: { 'X-App-Token': 'pw' }, body: ab }), env, ctx);
ok(bad.status === 400, 'hash mismatch');
let l = await call('GET', '/sfx');
ok(l.sfx.length === 2 && l.suggest.includes('足音'), 'list');
const got = await W.fetch(new Request('https://w/assets/get?h=' + x.d.item.h, { headers: { 'X-App-Token': 'pw' } }), env, ctx);
ok(got.status === 200 && (await got.arrayBuffer()).byteLength === 6, 'get body');
await put('ドア', new Uint8Array([9, 9, 9]).buffer, 'door');
let r = await call('POST', '/call/start', { charId: a.id });
{ const r0 = await call('POST', '/call/connect', { id: r.call.id }); await call('POST', '/call/say', { id: r0.call.id, sfx: true }); await call('POST', '/call/say', { id: r0.call.id, text: 'おーい' }); ok(!hang().sys.includes('効果音'), 'omote (Gemini) never'); await call('POST', '/call/end', { id: r0.call.id }); }
r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
const id = r.call.id;
await call('POST', '/call/say', { id, text: 'のど乾いた' });
{ await call('POST', '/call/say', { id, text: '', tsNote: 'なんだか肩が軽い気がして首をかしげる' }); ok(hang().sys.includes('⏱ たった今') && hang().sys.includes('肩が軽い'), 'tsNote rule (第127版)'); await call('POST', '/call/say', { id, text: 'どうしたの' }); ok(!hang().sys.includes('⏱ たった今'), 'tsNote only once'); }
// 第128版：時止めでぶつ切り（heard）・用意した反応の作り直し（tsRedo）
{ await call('POST', '/call/say', { id, text: 'ねえ話して' });
  const lastN = hang(); // 返事は「言葉1。言葉2。…」
  await call('POST', '/call/say', { id, text: '', tsNote: '首をかしげる', heard: 1 });
  const all = hang().raw + hang().sys;
  ok(all.includes('言葉1。……（ここで言葉が途切れた）') && hang().sys.includes('首をかしげる'), 'cut at heard (1:1)');
  await call('POST', '/call/say', { id, text: '', tsNote: 'あくびをする', tsRedo: true });
  const r2 = hang().raw; const cnt = (r2.match(/ここで言葉が途切れた/g) || []).length;
  ok(cnt === 1 && hang().sys.includes('あくびをする'), 'redo removes prepared reply ' + cnt);
  ok(hang().sys.includes('この返事は、この反応だけ') && !hang().sys.includes('この返事で'), 'reaction turn: only the reaction (第133版)');
  await call('POST', '/call/say', { id, text: 'なに？' });
  ok(hang().sys.includes('**この返事で**') && hang().sys.includes('⏱ この通話で、ふしぎなこと') && hang().sys.includes('あくびをする') && !hang().sys.includes('  - 首をかしげる\n') && hang().sys.includes('蒸し返して'), 'keeps bringing it up (redo replaced note)');
  await call('POST', '/call/say', { id, text: 'ふーん' }); ok(!hang().sys.includes('**この返事で**') && hang().sys.includes('蒸し返して'), 'wonder only on the next turn, then revisit');
}
{ const d3 = await call('POST', '/call/say', { id, spatial: true }); await call('POST', '/call/say', { id, text: '膝、いい？' }); ok(d3.spatial === true && hang().sys.includes('🎧 立ち位置') && hang().sys.includes('膝枕'), '1:1 spatial (第122版)'); await call('POST', '/call/say', { id, spatial: false }); }
ok(!hang().sys.includes('効果音'), 'off by default');
const n0 = ai.length;
let d = await call('POST', '/call/say', { id, sfx: true });
ok(d.sfx === true && ai.length === n0, 'toggle no reply');
await call('POST', '/call/say', { id, text: 'なに飲んでるの' });
ok(hang().grok && hang().sys.includes('🔈 効果音') && hang().sys.includes('使える音の名前：「飲む」「ため息」「ドア」'), 'rule with names (ura)');
d = await call('POST', '/call/say', { id, sfx: false });
await call('POST', '/call/say', { id, text: 'ふーん' });
ok(d.sfx === false && !hang().sys.includes('🔈 効果音'), 'off');
l = await call('POST', '/sfx/rename', { from: 'ため息', to: '深いため息' });
ok(l.sfx.some((y) => y.cat === '深いため息') && !l.sfx.some((y) => y.cat === 'ため息'), 'rename');
{ const em = await call('POST', '/call/end', { id }); // 第141版：1対1の通話の会話の履歴
  ok(em.message && em.message.meta && em.message.meta.log === true, 'callog has log flag');
  const lg = await call('GET', '/call/log?charId=' + encodeURIComponent(a.id + '#ura') + '&id=' + em.message.id);
  ok(lg.log && lg.log.transcript.some((x) => x.who === 'me' && x.text === 'のど乾いた') && lg.log.transcript.some((x) => x.who === 'char'), 'call log transcript');
  await call('POST', '/messages/delete', { charId: a.id + '#ura', ids: [em.message.id] });
  const gone = await W.fetch(new Request('https://w/call/log?charId=' + encodeURIComponent(a.id + '#ura') + '&id=' + em.message.id, { headers: { 'X-App-Token': 'pw' } }), env, ctx);
  ok(gone.status === 404, 'log deleted with message'); }
const c3 = (await call('POST', '/char', { char: { name: 'ミウ', prompt: 'p3', uraOnly: true, voice: 'miu' } })).char;
const ug = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id, c3.id] } })).group;
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const gid = r.call.id;
d = await call('POST', '/gcall/say', { id: gid, sfx: true });
await call('POST', '/gcall/say', { id: gid, text: 'みんな何してる？' });
ok(d.sfx === true && grp().sys.includes('その子が立てる音の合図'), 'group rule');
await call('POST', '/gcall/end', { id: gid });
// 第116版：名前ごとの作り方
let cf = await call('POST', '/sfx/cfg', { name: 'すする', mode: 'voice', text: '', cap: '' });
ok(cf.cfg['すする'].mode === 'voice', 'cfg saved');
r = await call('POST', '/call/start', { charId: a.id, ura: true }); r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, sfx: true }); await call('POST', '/call/say', { id: r.call.id, text: 'ねえ' });
ok(!hang().sys.includes('「すする」'), 'voice name without text not offered');
await call('POST', '/sfx/cfg', { name: 'すする', mode: 'voice', text: 'ずずっ', cap: '小さく' });
await call('POST', '/sfx/cfg', { name: 'ドア', mode: 'mix', text: 'ふぅ', cap: '' });
await call('POST', '/call/say', { id: r.call.id, text: 'ねえねえ' });
ok(hang().sys.includes('「すする」') && hang().sys.includes('「ドア」'), 'voice-only name offered');
await call('POST', '/call/end', { id: r.call.id });
// 第117版：使うキャラ
await call('POST', '/sfx/cfg', { name: 'すする', mode: 'voice', text: 'ずずっ', cap: '', who: [u.id + '#ura'] });
r = await call('POST', '/call/start', { charId: a.id, ura: true }); r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, sfx: true }); await call('POST', '/call/say', { id: r.call.id, text: 'ねえ' });
ok(hang().sys.includes('「ドア」') && !hang().sys.includes('「すする」'), 'other char only: hidden in 1:1');
await call('POST', '/call/end', { id: r.call.id });
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true }); r = await call('POST', '/gcall/connect', { id: r.call.id });
await call('POST', '/gcall/say', { id: r.call.id, sfx: true }); await call('POST', '/gcall/say', { id: r.call.id, text: 'みんな' });
ok(grp().sys.includes('「すする」（ウラだけ）') && grp().sys.includes('その子しか立てない'), 'group: only-char note');
ok(!grp().sys.includes('🎧 立ち位置'), 'spatial off by default');
{ const n0 = ai.length; const d2 = await call('POST', '/gcall/say', { id: r.call.id, spatial: true }); ok(d2.spatial === true && ai.length === n0, 'spatial toggle no reply'); }
await call('POST', '/gcall/say', { id: r.call.id, text: 'どこにいるの' });
ok(grp().sys.includes('🎧 立ち位置') && grp().sys.includes('《位置：場所》'), 'spatial rule (第121版)');
await call('POST', '/sfx/cfg', { name: 'ドア', mode: 'amb' });
{ const old = G.lines; G.lines = [{ speaker: 'アカリ', text: '《環境：ドア・ひたすら》うるさい' }, { speaker: 'ウラ', text: 'ほんとだね' }]; await call('POST', '/gcall/say', { id: r.call.id, text: 'なにこれ' }); G.lines = old; }
await call('POST', '/gcall/say', { id: r.call.id, text: 'ふーん' });
ok(grp().sys.includes('いま流れている音：アカリ：「ドア・ひたすら」') && !grp().sys.includes('ウラ：「ドア'), 'group amb per char ' + (grp().sys.match(/いま流れている音：.*/) || [''])[0]);
await call('POST', '/sfx/cfg', { name: 'ドア', mode: 'mix', text: 'ふぅ', cap: '' });
await call('POST', '/gcall/end', { id: r.call.id });
// 第118版：ずっと流れる音
await call('POST', '/sfx/cfg', { name: 'ドア', mode: 'amb' });
r = await call('POST', '/call/start', { charId: a.id, ura: true }); r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, sfx: true }); await call('POST', '/call/say', { id: r.call.id, text: 'ねえ' });
ok(hang().sys.includes('🔊 ずっと流れる音') && hang().sys.includes('使える名前：「ドア」') && hang().sys.includes('いま流れている音：なし') && !hang().sys.includes('使える音の名前：「飲む」「ため息」「ドア」'), 'amb rule');
N.m = ['《環境：ドア・大きく》うるさいね']; await call('POST', '/call/say', { id: r.call.id, text: 'ほんとに' }); N.m = null;
await call('POST', '/call/say', { id: r.call.id, text: 'え？' });
ok(hang().sys.includes('いま流れている音：「ドア・大きく」（止めるまで、あなたが話すたびに鳴る') && hang().sys.includes('あなたが話している間だけ後ろで鳴る'), 'amb now');
N.m = ['《環境：止める》静かになった']; await call('POST', '/call/say', { id: r.call.id, text: 'うん' }); N.m = null;
await call('POST', '/call/say', { id: r.call.id, text: 'そっか' });
ok(hang().sys.includes('いま流れている音：なし'), 'amb stopped');
await call('POST', '/call/end', { id: r.call.id });
await call('POST', '/sfx/cfg', { name: 'ドア', mode: 'mix', text: 'ふぅ', cap: '' });
l = await call('POST', '/sfx/rename', { from: 'ドア', to: '扉' });
ok(l.cfg['扉'] && l.cfg['扉'].mode === 'mix' && !l.cfg['ドア'], 'rename moves cfg');
cf = await call('POST', '/sfx/cfg', { name: 'すする', mode: '' });
ok(!cf.cfg['すする'], 'cfg removed');
// 第125版：時止めの効果音選び
{ const n0 = ai.length; const pk = await call('POST', '/sfx/pick', { text: 'ドアをそっと開ける' }); ok(typeof pk.name === 'string' && pk.name.length > 0 && (await call('GET', '/sfx')).sfx.some((y) => y.cat === pk.name), 'pick returns a recorded name ' + JSON.stringify(pk)); ok(ai.length === n0 + 1 && ai[ai.length - 1].grok !== false, 'pick asked AI once'); }
await call('DELETE', '/sfx?id=' + x.d.item.id);
l = await call('GET', '/sfx');
ok(l.sfx.length === 2 && !l.sfx.some((y) => y.cat === '飲む') && l.cfg['扉'], 'delete');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
