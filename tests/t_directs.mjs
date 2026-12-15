// 第110版：グループ通話の🎬 指示（全体・キャラごと）と、［勝手に話す］で話が噛み合うようにした決まり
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
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
const og = (await call('POST', '/ogroup', { group: { name: 'テニス部', members: [a.id, b.id], lateJoin: true } })).group;
let r = await call('POST', '/gcall/start', { groupId: og.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const id = r.call.id;
// ①勝手に話す：ひとつの話題を続ける決まり
await call('POST', '/gcall/say', { id, text: '' , auto: true });
let s = grp().sys;
ok(s.includes('［勝手に話す］') && s.includes('みんなで、ひとつの話題を続ける') && s.includes('直前の人の言葉を無視して、自分の話をしない') && s.includes('いきなり無関係な話に飛ばない'), 'auto rule: coherent single topic');
// ②指示を入れる（返事は作らない）→ 次の返事から
const n0 = ai.length;
let d = await call('POST', '/gcall/say', { id, directs: { all: '週末の旅行の行き先を決める', chars: { [a.id]: '温泉を推す', [b.id]: '  ', nope: 'x' } } });
ok(ai.length === n0 && d.lines.length === 0 && d.directs.all === '週末の旅行の行き先を決める' && d.directs.chars[a.id] === '温泉を推す' && !d.directs.chars[b.id] && !d.directs.chars.nope, 'directs saved, no AI call');
ok((await call('GET', '/call?id=' + id)).call.directs.all.includes('旅行'), 'call shows directs');
await call('POST', '/gcall/say', { id, text: '', auto: true });
s = grp().sys;
ok(s.includes('ユーザーからの指示') && s.includes('週末の旅行の行き先を決める') && s.includes('- 朱里：温泉を推す') && !s.includes('美羽：'), 'prompt has directions');
await call('POST', '/gcall/say', { id, text: 'どこがいい？' });
ok(grp().sys.includes('朱里：温泉を推す'), 'directions also in normal turns');
// ③なしにする
d = await call('POST', '/gcall/say', { id, directs: { all: '', chars: {} } });
ok(d.directs === null, 'cleared');
await call('POST', '/gcall/say', { id, text: 'ふむ' });
ok(!grp().sys.includes('ユーザーからの指示'), 'no directions after clear');
await call('POST', '/gcall/end', { id });
// ④裏のグループでも
const ug = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id] } })).group;
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
await call('POST', '/gcall/say', { id: r.call.id, directs: { all: '', chars: { [u.id]: 'ずっと眠そうにしている' } } });
await call('POST', '/gcall/say', { id: r.call.id, text: '', auto: true });
ok(grp().grok && grp().sys.includes('ウラ：ずっと眠そうにしている') && grp().sys.includes('みんなで、ひとつの話題を続ける'), 'ura group');
await call('POST', '/gcall/end', { id: r.call.id });
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
