// 第99版：通話の［🎲 遊ぶ］に足した7つ（20の質問・ウミガメのスープ・物語リレー・2つの本当と1つの嘘・NGワード・人狼・読み聞かせ）。答えを覚えておく game_secret・画面に出す game_info
import W from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
const flush = async () => { while (waits.length) await waits.shift(); };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); const d = await r.json(); await flush(); if (!r.ok) throw Object.assign(new Error(p + ' ' + JSON.stringify(d)), { status: r.status }); return d; };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const ai = []; const GS = { secret: '', info: '' }; const gx = (sch) => (sch.includes('game_secret') ? { game_secret: GS.secret, game_info: GS.info } : {}); const N = { n: 1 }; const G = { lines: [{ speaker: 'アカリ', text: 'ねえ、聞いてる？' }, { speaker: 'ウラ', text: 'うん、聞いてるよ。' }], ramble: [{ speaker: 'トリビア', text: 'ところでカタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }] };
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text, sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  const user = grok ? body.messages.slice(1).map((x) => typeof x.content === 'string' ? x.content : '').join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('|')).join('\n');
  const img = JSON.stringify(grok ? body.messages : body.contents).match(/"type":"image_url"|inlineData/g) || [];
  ai.push({ sys, sch, user, grok, imgs: img.length, raw: grok ? JSON.stringify(body.messages) : JSON.stringify(body.contents) });
  let out;
  if (sch.includes('wait_user')) out = { lines: G.lines, wait_user: false, ...gx(sch), ...(sch.includes('photo_desc') ? { photo_desc: '猫の寝顔' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('ramble') ? { ramble: G.ramble } : {}) };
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

const hang = () => ai.filter((x) => x.sch.includes('"hangup"')).at(-1);
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
// ①表の1対1：20の質問。答えを覚えて、次の番にも渡す
let r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
const id1 = r.call.id;
ok(hang().sys.includes('20の質問') && hang().sys.includes('ウミガメのスープ') && hang().sys.includes('読み聞かせ'), 'general rule lists new games');
ok(!hang().sch.includes('game_secret'), 'no game: no game_secret in schema');
GS.secret = 'りんご'; GS.info = '';
let d = await call('POST', '/call/say', { id: id1, game: 'twenty' });
ok(d.mode && d.mode.game === 'twenty' && hang().sch.includes('game_secret') && hang().sys.includes('今は遊んでいる：20の質問'), 'twenty starts with secret schema');
ok(hang().sys.includes('（まだ決めていない）'), 'first turn: secret not decided yet');
GS.secret = '';
d = await call('POST', '/call/say', { id: id1, text: '食べ物ですか？' });
ok(hang().sys.includes('内緒のメモ（今のゲームの答えなど・ユーザーには言わない）：りんご'), 'secret remembered for next turn');
ok(d.mode && d.mode.game === 'twenty' && !d.mode.info, 'mode returned during game (no info)');
let c = await call('GET', '/call?id=' + id1);
ok(!JSON.stringify(c).includes('りんご'), 'secret never sent to the app');
// 別のゲームに替えたら、答えは消える
GS.secret = '';
d = await call('POST', '/call/say', { id: id1, game: 'umigame' });
ok(hang().sys.includes('ウミガメのスープ') && hang().sys.includes('（まだ決めていない）') && !hang().sys.includes('りんご'), 'switching game clears secret');
GS.secret = '男は昔、遭難したときに…';
await call('POST', '/call/say', { id: id1, text: '問題を出して' });
GS.secret = '';
await call('POST', '/call/say', { id: id1, text: '男は船乗りですか？' });
ok(hang().sys.includes('男は昔、遭難したときに'), 'umigame truth kept');
// 物語リレーは答えを持たない
d = await call('POST', '/call/say', { id: id1, game: 'relay' });
ok(d.mode.game === 'relay' && !hang().sch.includes('game_secret') && hang().sys.includes('物語リレー'), 'relay: no secret');
d = await call('POST', '/call/say', { id: id1, game: 'truthlie' });
ok(hang().sch.includes('game_secret') && hang().sys.includes('2つの本当と1つの嘘'), 'truthlie: secret');
// グループだけのゲームは1対1では始まらない
d = await call('POST', '/call/say', { id: id1, game: 'ngword' });
ok(d.mode && d.mode.game === '' && !hang().sys.includes('今は遊んでいる'), 'ngword refused in 1:1');
// 読み聞かせ：長く話してよい
N.n = 12;
d = await call('POST', '/call/say', { id: id1, game: 'story' });
ok(d.lines.length === 10 && hang().sys.includes('ふだんより長く話してよい'), 'story: up to 10 lines');
// 第124版：8つの遊び
for (const [g, w] of [['moshimo', 'もしもトーク'], ['sanwords', '3つの単語'], ['bunki', '人生の分岐点'], ['shiawase', '小さな幸せ'], ['hantai', '反対言葉'], ['nenpyo', '人生の年表'], ['museum', '音声ガイド']]) {
  d = await call('POST', '/call/say', { id: id1, game: g });
  ok(d.mode.game === g && hang().sys.includes(w) && !hang().sch.includes('game_secret'), 'new game ' + g);
}
d = await call('POST', '/call/say', { id: id1, game: 'kazuate' });
ok(d.mode.game === 'kazuate' && hang().sys.includes('もっと上') && hang().sch.includes('game_secret'), 'kazuate keeps secret');
d = await call('POST', '/call/say', { id: id1, game: '' });
ok(d.lines.length === 3, 'normal: back to 3 lines');
N.n = 1;
await call('POST', '/call/end', { id: id1 });
// ②裏の1対1（Grok）でも答えを覚える
r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
GS.secret = '2番目が嘘';
await call('POST', '/call/say', { id: r.call.id, game: 'truthlie' });
GS.secret = '';
await call('POST', '/call/say', { id: r.call.id, text: '2番目！' });
ok(hang().grok && hang().sys.includes('2番目が嘘'), 'ura 1:1 keeps secret (Grok)');
await call('POST', '/call/end', { id: r.call.id });
// ③裏のグループ：NGワード（みんなの言葉が画面に出る・あなたの言葉は出ない）・人狼
const g = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id] } })).group;
r = await call('POST', '/gcall/start', { groupId: g.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const gid = r.call.id;
GS.secret = 'アカリ：本当／ウラ：ごはん／ユーザー：楽しい'; GS.info = 'アカリ：本当／ウラ：ごはん';
d = await call('POST', '/gcall/say', { id: gid, game: 'ngword' });
ok(d.mode && d.mode.game === 'ngword' && d.mode.info === 'アカリ：本当／ウラ：ごはん' && grp().sys.includes('NGワードゲーム'), 'ngword in group: info for the screen');
GS.secret = ''; GS.info = '';
d = await call('POST', '/gcall/say', { id: gid, text: 'きょうは楽しいね' });
ok(grp().sys.includes('ユーザー：楽しい') && d.mode.info === 'アカリ：本当／ウラ：ごはん', 'ngword: secret and info kept');
c = await call('GET', '/call?id=' + gid);
ok(c.call.gameInfo === 'アカリ：本当／ウラ：ごはん' && !JSON.stringify(c).includes('ユーザー：楽しい'), 'call shows info but not the secret');
GS.secret = '人狼はウラ'; GS.info = 'あなたは村人です';
d = await call('POST', '/gcall/say', { id: gid, game: 'werewolf' });
ok(d.mode.game === 'werewolf' && d.mode.info === 'あなたは村人です' && grp().sys.includes('人狼（かんたん版）'), 'werewolf: your role');
GS.secret = ''; GS.info = '';
await call('POST', '/gcall/say', { id: gid, text: 'ウラさんが怪しい' });
ok(grp().sys.includes('人狼はウラ'), 'werewolf: secret kept');
d = await call('POST', '/gcall/say', { id: gid, game: 'story' });
ok(grp().sys.includes('語り手は1人') && !grp().sch.includes('game_secret') && !d.mode.info, 'group story: one narrator, info cleared');
await call('POST', '/gcall/end', { id: gid });
// ⑤第102版：2つの本当と1つの嘘：嘘の場所はサーバーのくじ（いつも3番目にならない）・新しく出したら決め直す
r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
const pos = new Set(); const lp = () => { const m = hang().sys.match(/嘘を(\d)番目にする/); return m ? +m[1] : 0; };
for (let i = 0; i < 24; i++) { GS.secret = ''; await call('POST', '/call/say', { id: r.call.id, game: 'truthlie' }); pos.add(lp()); await call('POST', '/call/say', { id: r.call.id, game: '' }); }
ok(pos.size === 3 && !pos.has(0), 'lie position varies 1-3: ' + [...pos].sort().join(','));
await call('POST', '/call/say', { id: r.call.id, game: 'quiz' });
ok(lp() === 0, 'other games: no lie position');
await call('POST', '/call/say', { id: r.call.id, game: 'truthlie' });
const seen = new Set();
for (let i = 0; i < 16; i++) { GS.secret = '嘘は' + i; await call('POST', '/call/say', { id: r.call.id, text: '次の問題' }); seen.add(lp()); }
ok(seen.size >= 2, 'new round re-rolls the position: ' + [...seen].sort().join(','));
GS.secret = '';
await call('POST', '/call/end', { id: r.call.id });
// ④寝落ち通話でも読み聞かせ
r = await call('POST', '/call/start', { charId: a.id, sleep: true });
r = await call('POST', '/call/connect', { id: r.call.id });
d = await call('POST', '/call/say', { id: r.call.id, game: 'story' });
ok(d.mode.game === 'story' && hang().sys.includes('眠りやすい静かなお話'), 'sleep call: story');
await call('POST', '/call/end', { id: r.call.id });
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
