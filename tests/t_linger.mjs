// 第111版：通話の「もう少しだけ」（言葉で切ろうとしたら、ときどき引き止める）と、寝落ちのあとの朝のメッセージ
import W from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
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
  else if (sch.includes('"hangup"')) out = { messages: Array.from({ length: N.n }, (_, i) => `言葉${i + 1}。`), hangup: false, ...gx(sch), ...(sch.includes('photo_desc') ? { photo_desc: '夕焼けの海' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('"wake"') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りしながら話した。' };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
await call('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await call('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表の設定', uraCharPrompt: '裏の設定', voice: 'akari' } })).char;
const u = (await call('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
await call('POST', '/send', { charId: a.id, text: 'こんにちは' }); await call('POST', '/reply', { charId: a.id });



const hang = () => ai.filter((x) => x.sch.includes('"hangup"')).at(-1);
const R0 = Math.random;
// ①もう少しだけ：くじに当たったら引き止める（hangup は false）・その通話で1回まで
let r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
const id = r.call.id;
await call('POST', '/call/say', { id, text: '今日は楽しかった' });
ok(!hang().sys.includes('もう少しだけ'), 'normal text: no linger');
Math.random = () => 0.1;
let d = await call('POST', '/call/say', { id, text: 'そろそろ切るね' });
Math.random = R0;
ok(hang().sys.includes('今回（最優先）：もう少しだけ') && hang().sys.includes('せーので一緒に切ろう') && d.hangup === false, 'bye + lucky → linger, no hangup');
Math.random = () => 0.1;
await call('POST', '/call/say', { id, text: 'やっぱり切るね、またね' });
Math.random = R0;
ok(!hang().sys.includes('もう少しだけ'), 'only once per call');
await call('POST', '/call/end', { id });
r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
Math.random = () => 0.9;
await call('POST', '/call/say', { id: r.call.id, text: 'じゃあね' });
Math.random = R0;
ok(!hang().sys.includes('もう少しだけ'), 'unlucky → normal');
await call('POST', '/call/end', { id: r.call.id });
// 寝落ち通話ではしない
r = await call('POST', '/call/start', { charId: a.id, sleep: true });
r = await call('POST', '/call/connect', { id: r.call.id });
Math.random = () => 0.1;
await call('POST', '/call/say', { id: r.call.id, text: 'おやすみ' });
Math.random = R0;
ok(!hang().sys.includes('もう少しだけ'), 'sleep call: no linger');
const sid = r.call.id;
// ②寝落ちのあとの朝：ユーザーが寝落ちで切れた → 朝のメッセージを予約
await call('POST', '/call/end', { id: sid, by: 'sleep' });
const pend = await env.DB.prepare("SELECT k,v FROM kv WHERE k >= 'mafter:' AND k < 'mafter;'").all();
ok(pend.results.length === 1 && pend.results[0].k === 'mafter:' + a.id, 'morning message planned');
const p = JSON.parse(pend.results[0].v);
const jh = new Date(p.due + 9 * 3600e3).getUTCHours();
ok(p.texts.length === 2 && jh >= 7 && jh < 9 && p.due > Date.now(), 'due next morning 7-9 JST');
ok(ai.some((x) => x.sch.includes('"texts"') && x.sys.includes('ユーザーが先に眠ってしまった') && x.sys.includes('寝息')), 'prompt for morning message');
// 朝になったら送る
await env.DB.prepare('UPDATE kv SET v=? WHERE k=?').bind(JSON.stringify({ ...p, due: Date.now() - 1000 }), 'mafter:' + a.id).run();
await W.scheduled({ scheduledTime: Date.now() }, env, { waitUntil: (x) => waits.push(x) }); await flush();
const msgs = await env.DB.prepare("SELECT text FROM messages WHERE char_id=? AND sender='char' ORDER BY id DESC LIMIT 2").bind(a.id).all();
ok(msgs.results.map((m) => m.text).includes('寝息、聞こえてて安心した'), 'sent in the morning');
ok(!(await env.DB.prepare("SELECT k FROM kv WHERE k = ?").bind('mafter:' + a.id).first()), 'removed after sending');
// ③先にユーザーが話しかけていたら送らない
r = await call('POST', '/call/start', { charId: a.id, sleep: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: 'ねむい' });
await call('POST', '/call/end', { id: r.call.id, by: 'sleep' });
await call('POST', '/send', { charId: a.id, text: 'おはよう！' });
const p2 = JSON.parse((await env.DB.prepare('SELECT v FROM kv WHERE k=?').bind('mafter:' + a.id).first()).v);
await env.DB.prepare('UPDATE kv SET v=? WHERE k=?').bind(JSON.stringify({ ...p2, due: Date.now() - 1000 }), 'mafter:' + a.id).run();
const before = (await env.DB.prepare("SELECT COUNT(*) n FROM messages WHERE char_id=? AND sender='char'").bind(a.id).first()).n;
await W.scheduled({ scheduledTime: Date.now() }, env, { waitUntil: (x) => waits.push(x) }); await flush();
const sentAfter = await env.DB.prepare("SELECT text FROM messages WHERE char_id=? AND sender='char' AND text=? ").bind(a.id, 'おはよ。昨日、先に寝ちゃったね').all();
ok(sentAfter.results.length === 1, 'user spoke first → no second morning message');
// ④自分で切った寝落ち通話・記憶を引き継がない寝落ち通話は予約しない
r = await call('POST', '/call/start', { charId: a.id, sleep: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: 'またね' });
await call('POST', '/call/end', { id: r.call.id });
r = await call('POST', '/call/start', { charId: a.id, sleep: true, keep: false });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: 'ねむ' });
await call('POST', '/call/end', { id: r.call.id, by: 'sleep' });
ok(!(await env.DB.prepare('SELECT k FROM kv WHERE k=?').bind('mafter:' + a.id).first()), 'not planned for hang-up by me / nokeep');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
