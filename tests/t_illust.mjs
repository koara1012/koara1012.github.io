// 第105版：裏の通話の🎨 挿絵モード（イラストを送る→映っている子が当事者としてその場面のセリフ・ユーザーに話しかけない・1枚ごと・記憶やまとめに入れない）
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



const IMG = 'data:image/jpeg;base64,' + Buffer.from('fakejpegdata').toString('base64');
const hang = () => ai.filter((x) => x.sch.includes('"hangup"')).at(-1);
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
// ①裏の1対1：オン（返事は作らない）→ 挿絵＋状況・指示 → 長く・当事者・ユーザーに話しかけない
let r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
const id = r.call.id;
await call('POST', '/call/say', { id, text: 'こんばんは' });
let n0 = ai.length;
let d = await call('POST', '/call/say', { id, illust: true });
ok(ai.length === n0 && d.lines.length === 0 && d.mode.illust === true, 'toggle on: no AI call');
ok((await call('GET', '/call?id=' + id)).call && true, 'call ok');
N.n = 12;
d = await call('POST', '/call/say', { id, photo: IMG, album: true, pid: 'p1', text: '雨の中、傘を差し出しているところ' });
let s = hang().sys;
ok(s.includes('🎨 挿絵モード') && s.includes('「アカリ」') && s.includes('ナレーション・地の文・ト書き・状況説明は書かない') && s.includes('ユーザー（あなたに電話している相手）には決して話しかけない') && s.includes('相手がいるときは、心の声・独り言は決して入れない') && s.includes('この1枚だけの新しい場面') && s.includes('40秒〜1分'), 'illust rule');
ok(hang().raw.includes('ユーザーが送った挿絵のイラスト') && hang().raw.includes('（挿絵の状況・指示）雨の中、傘を差し出しているところ') && hang().grok, 'image + instruction sent to Grok');
ok(d.lines.length === 10, 'long reply (up to 10 lines)');
d = await call('POST', '/call/say', { id, photo: IMG, album: true, pid: 'p2' });
ok(hang().sys.includes('🎨 挿絵モード') && !hang().user.includes('（挿絵の状況・指示）（') , 'second illustration without text');
N.n = 1;
d = await call('POST', '/call/say', { id, illust: false });
ok(!d.mode.illust, 'toggle off');
await call('POST', '/call/say', { id, photo: IMG, album: true, pid: 'p3' });
ok(!hang().sys.includes('🎨 挿絵モード') && hang().sys.includes('写真を見せてもらった'), 'off: normal album photo');
await call('POST', '/call/end', { id });
const sums = ai.filter((x) => x.sch.includes('"summary"'));
ok(sums.length && !sums.at(-1).user.includes('傘を差し出') && !sums.at(-1).user.includes('言葉3。') && sums.at(-1).user.includes('こんばんは'), 'summary excludes illustration scenes');
// ②挿絵だけの通話はまとめない
r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, illust: true });
const ns = ai.filter((x) => x.sch.includes('"summary"')).length;
await call('POST', '/call/say', { id: r.call.id, photo: IMG, album: true, pid: 'q1' });
await call('POST', '/call/end', { id: r.call.id });
ok(ai.filter((x) => x.sch.includes('"summary"')).length === ns, 'illustration-only call: no summary');
// ③裏のグループ：映っている子だけが話す
const c3 = (await call('POST', '/char', { char: { name: 'ミウ', prompt: 'p3', uraOnly: true, voice: 'miu' } })).char;
const ug = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id, c3.id] } })).group;
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const gid = r.call.id;
d = await call('POST', '/gcall/say', { id: gid, illust: true });
ok(d.mode.illust === true, 'group toggle');
n0 = ai.length;
d = await call('POST', '/gcall/say', { id: gid, photo: IMG, album: true, pid: 'g1', who: [u.id, c3.id, 'nope'], text: '' });
s = grp().sys;
ok(s.includes('話すのは「ウラ」・「ミウ」だけ') && !s.includes('話すのは「アカリ」'), 'group: only chosen speakers');
await call('POST', '/gcall/end', { id: gid });
ok(!(await call('GET', '/group/memory?id=' + ug.id).catch(() => ({ memory: [] }))).memory.some((m) => String(m.text || m).includes('言葉')), 'group memory untouched by illustrations');
// ④表の通話では挿絵モードは使えない（ふつうのアルバムの写真）
r = await call('POST', '/call/start', { charId: a.id, test: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, illust: true });
await call('POST', '/call/say', { id: r.call.id, photo: IMG, album: true, pid: 'o1' });
ok(!hang().sys.includes('🎨 挿絵モード'), 'omote: no illustration mode');
await call('POST', '/call/end', { id: r.call.id });
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
