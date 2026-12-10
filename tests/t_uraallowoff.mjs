// 第101版：裏の通話（1対1・グループ）が終わったら、止めていても動かす例外（uraAllowIds）を自動で外す。表はそのまま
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
  else if (sch.includes('"hangup"')) out = { messages: Array.from({ length: N.n }, (_, i) => `言葉${i + 1}。`), hangup: false, ...gx(sch), ...(sch.includes('photo_desc') ? { photo_desc: '夕焼けの海' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('"wake"') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りしながら話した。' };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
await call('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await call('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表の設定', uraCharPrompt: '裏の設定', voice: 'akari' } })).char;
const u = (await call('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
await call('POST', '/send', { charId: a.id, text: 'こんにちは' }); await call('POST', '/reply', { charId: a.id });



const b = (await call('POST', '/char', { char: { name: '美羽', prompt: 'p2', voice: 'miu' } })).char;
const allow = async () => (await call('GET', '/sync?since=0')).settings.uraAllowIds || [];
const ug = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id] } })).group;
await call('POST', '/settings', { settings: { uraPaused: true, uraAllowIds: [a.id, u.id, ug.id] } });
// ①裏の1対1の通話が終わったら、その子だけ外れる
let r = await call('POST', '/call/start', { charId: a.id, ura: true, test: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: 'もしもし' });
await call('POST', '/call/end', { id: r.call.id });
let l = await allow();
ok(!l.includes(a.id) && l.includes(u.id) && l.includes(ug.id), 'ura 1:1 call end → only that char removed');
ok((await call('GET', '/sync?since=0')).settings.uraPaused === true, 'ura stays paused');
// ②裏のグループ通話が終わったら、グループが外れる（メンバーの例外はそのまま）
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
await call('POST', '/gcall/say', { id: r.call.id, text: 'やあ' });
await call('POST', '/gcall/end', { id: r.call.id });
l = await allow();
ok(!l.includes(ug.id) && l.includes(u.id), 'ura group call end → group removed, member kept');
// ③つながらなかった呼び出しでは外さない
await call('POST', '/settings', { settings: { uraAllowIds: [u.id, ug.id] } });
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true });
await call('POST', '/gcall/end', { id: r.call.id });
ok((await allow()).includes(ug.id), 'cancelled before connect → kept');
// ④表の通話では何も変えない
await call('POST', '/settings', { settings: { uraPaused: false, uraAllowIds: [a.id] } });
r = await call('POST', '/call/start', { charId: a.id, test: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: 'もしもし' });
await call('POST', '/call/end', { id: r.call.id });
ok((await allow()).includes(a.id), 'omote call → exception untouched');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
