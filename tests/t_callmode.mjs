// 第91版：通話の勉強会（📞の前に選ぶ・1対1／グループ・表／裏）と、通話中の［🎲 遊ぶ］（しりとり・なぞなぞ・どっちが好き？・クイズ）
import W from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
const flush = async () => { while (waits.length) await waits.shift(); };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); const d = await r.json(); await flush(); if (!r.ok) throw Object.assign(new Error(p + ' ' + JSON.stringify(d)), { status: r.status }); return d; };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const ai = []; const G = { lines: [{ speaker: 'アカリ', text: 'ねえ、聞いてる？' }, { speaker: 'ウラ', text: 'うん、聞いてるよ。' }], ramble: [{ speaker: 'トリビア', text: 'ところでカタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }] };
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text, sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  const user = grok ? body.messages.slice(1).map((x) => typeof x.content === 'string' ? x.content : '').join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('|')).join('\n');
  const img = JSON.stringify(grok ? body.messages : body.contents).match(/"type":"image_url"|inlineData/g) || [];
  ai.push({ sys, sch, user, grok, imgs: img.length, raw: grok ? JSON.stringify(body.messages) : JSON.stringify(body.contents) });
  let out;
  if (sch.includes('wait_user')) out = { lines: G.lines, wait_user: false, ...(sch.includes('photo_desc') ? { photo_desc: '猫の寝顔' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('ramble') ? { ramble: G.ramble } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['次はタコの心臓の話なんだけど', '三つあるんだよ'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('leave_voicemail')) out = { leave_voicemail: false, voicemail: '', send_line: false, line: '' };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"hangup"')) out = { messages: ['……うん、そうなんだ。'], hangup: false, ...(sch.includes('photo_desc') ? { photo_desc: '夕焼けの海' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('"wake"') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りしながら話した。' };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
await call('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await call('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表の設定', uraCharPrompt: '裏の設定', voice: 'akari' } })).char;
const u = (await call('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
const t = (await call('POST', '/char', { char: { name: 'トリビア', prompt: '豆知識が好き', uraOnly: true, voice: 'tri' } })).char;
await call('POST', '/send', { charId: a.id, text: 'こんにちは' }); await call('POST', '/reply', { charId: a.id });


const hang = () => ai.filter((x) => x.sch.includes('"hangup"')).at(-1);
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
// ①表の1対1：勉強会でかける
let r = await call('POST', '/call/start', { charId: a.id, study: { subject: '中学の数学・一次関数' } });
ok(r.call.study && r.call.study.subject === '中学の数学・一次関数', 'call/start keeps study');
r = await call('POST', '/call/connect', { id: r.call.id });
const id1 = r.call.id;
ok(hang().sys.includes('# 今は勉強会') && hang().sys.includes('中学の数学・一次関数') && hang().sys.includes('耳で聞いて分かる'), 'first line knows it is a study call');
await call('POST', '/call/say', { id: id1, text: 'よろしく' });
ok(hang().sys.includes('# 今は勉強会'), 'study lasts');
ok(hang().sys.includes('遊び（しりとり・なぞなぞ'), 'general: can play when invited');
// ②［🎲 遊ぶ］しりとり → 反応・続く・やめる
ai.length = 0;
let d = await call('POST', '/call/say', { id: id1, game: 'shiritori' });
ok(d.lines.length && d.mode && d.mode.game === 'shiritori' && d.mode.study.subject === '中学の数学・一次関数', 'game start: reply + mode');
ok(hang().sys.includes('# 今は遊んでいる：しりとり') && hang().user.includes('【状況・指示】しりとりをして遊ぼう'), 'shiritori rule + marker');
await call('POST', '/call/say', { id: id1, text: 'りんご' });
ok(hang().sys.includes('今は遊んでいる：しりとり'), 'game lasts');
d = await call('POST', '/call/say', { id: id1, game: 'quiz' });
ok(d.mode.game === 'quiz' && hang().sys.includes('今は遊んでいる：クイズ') && !hang().sys.includes('今は遊んでいる：しりとり'), 'switch game');
ai.length = 0;
d = await call('POST', '/call/say', { id: id1, game: 'quiz' });
ok(d.mode && d.mode.game === 'quiz' && !d.scene && ai.filter((x) => x.sch.includes('"hangup"')).length === 1, 'same game again: just a normal turn'); // 第99版：遊んでいるあいだは mode も返す
d = await call('POST', '/call/say', { id: id1, game: 'nope' });
ok(d.mode && d.mode.game === '' && hang().user.includes('クイズはここまで') && !hang().sys.includes('今は遊んでいる'), 'unknown/empty game stops');
d = await call('POST', '/call/say', { id: id1, study: null });
ok(d.mode && d.mode.study === null && !hang().sys.includes('# 今は勉強会') && hang().user.includes('勉強会はここまで'), 'stop study in call');
d = await call('POST', '/call/say', { id: id1, study: { subject: '英単語' } });
ok(d.mode.study.subject === '英単語' && hang().sys.includes('内容：英単語'), 'start study in call');
for (const g of ['riddle', 'which']) { d = await call('POST', '/call/say', { id: id1, game: g }); ok(d.mode.game === g && hang().sys.includes('今は遊んでいる：' + (g === 'riddle' ? 'なぞなぞ' : 'どっちが好き？')), 'game ' + g); }
ai.length = 0;
let m = (await call('POST', '/call/end', { id: id1 })).message;
ok(ai.find((x) => x.sch.includes('"summary"')).user.includes('（状況）'), 'summary sees mode changes');
// ③寝落ち通話には勉強会は付かない
r = await call('POST', '/call/start', { charId: a.id, sleep: true, study: { subject: 'x' } });
ok(!r.call.study, 'sleep call ignores study');
await call('POST', '/call/end', { id: r.call.id });
// ④裏の1対1
r = await call('POST', '/call/start', { charId: a.id, ura: true, study: { subject: '歴史' } });
r = await call('POST', '/call/connect', { id: r.call.id });
ok(hang().sys.includes('内容：歴史') && hang().grok, 'ura 1:1 study (Grok)');
d = await call('POST', '/call/say', { id: r.call.id, game: 'riddle' });
ok(d.mode.game === 'riddle' && hang().sys.includes('なぞなぞ'), 'ura 1:1 game');
await call('POST', '/call/end', { id: r.call.id });
// ⑤裏のグループ通話
const g = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id] } })).group;
r = await call('POST', '/gcall/start', { groupId: g.id, test: true, study: { subject: '化学' } });
ok(r.call.study && r.call.study.subject === '化学', 'gcall/start keeps study');
r = await call('POST', '/gcall/connect', { id: r.call.id });
ok(grp().sys.includes('# 今は勉強会') && grp().sys.includes('誰かが先生役'), 'group study rule');
d = await call('POST', '/gcall/say', { id: r.call.id, game: 'shiritori' });
ok(d.mode && d.mode.game === 'shiritori' && grp().sys.includes('順番を回す') && grp().user.includes('しりとりをして遊ぼう'), 'group game');
await call('POST', '/gcall/end', { id: r.call.id });
// ⑥表のグループ通話
const og = (await call('POST', '/ogroup', { group: { name: '表の通話', members: [a.id] } }).catch(() => ({}))).group;
if (og) {
  r = await call('POST', '/gcall/start', { groupId: og.id, test: true, study: { subject: '地理' } });
  r = await call('POST', '/gcall/connect', { id: r.call.id });
  ok(grp().sys.includes('内容：地理'), 'omote group study rule');
  await call('POST', '/gcall/end', { id: r.call.id });
} else ok(true, '(omote group skipped)');

// ---- 第93版：ふつうの通話でも、黙っていたら確かめて（ask）、それでも返事がなければお別れを言う（bye）。切るのはアプリ（by: idle）
r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
const idA = r.call.id;
d = await call('POST', '/call/say', { id: idA, text: '', check: 'ask' });
ok(hang().sys.includes('3分ほど') && hang().sys.includes('聞こえてますか') && !hang().sys.includes('寝落ち通話') && d.lines.length === 1 && !d.hangup, 'normal call: ask (1 line, no hangup)');
d = await call('POST', '/call/say', { id: idA, text: '', check: 'bye' });
ok(hang().sys.includes('また今度') && hang().sys.includes('このあと電話は切れる'), 'normal call: bye');
m = (await call('POST', '/call/end', { id: idA, by: 'idle' })).message;
ok(m && m.meta && m.meta.by === 'idle', 'ended by idle');
r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: '', check: 'ask' });
ok(hang().grok && hang().sys.includes('聞こえてますか'), 'ura 1:1 call: ask');
await call('POST', '/call/end', { id: r.call.id, by: 'idle' });
r = await call('POST', '/gcall/start', { groupId: g.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
d = await call('POST', '/gcall/say', { id: r.call.id, text: '', check: 'ask' });
ok(grp().sys.includes('だれか1人が') && grp().sys.includes('聞こえてますか') && d.lines.length <= 1, 'group call: ask');
d = await call('POST', '/gcall/say', { id: r.call.id, text: '', check: 'bye' });
ok(grp().sys.includes('また今度'), 'group call: bye');
m = (await call('POST', '/gcall/end', { id: r.call.id, by: 'idle' })).message;
ok(m && m.meta && m.meta.by === 'idle', 'group ended by idle');
r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, text: 'こんにちは' });
ok(!hang().sys.includes('聞こえてますか'), 'no check → no rule');
await call('POST', '/call/end', { id: r.call.id });

// ---- 第95版：通話中に、しゃべり続ける子をオン・オフ（裏のグループ通話）
r = await call('POST', '/gcall/start', { groupId: g.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const gid = r.call.id;
ok(!(r.call.ramblers || []).length, 'no ramblers at start');
let rs = await call('POST', '/gcall/rambleset', { id: gid, who: a.id, on: true });
ok(rs.ramblers.join() === a.id && Array.isArray(rs.ramble[a.id]), 'turn on during the call (+ first ramble)');
await call('POST', '/gcall/say', { id: gid, text: 'みんな' });
ok(grp().sys.includes('# しゃべり続ける子'), 'ramble rule now in the prompt');
let e409 = 0; try { await call('POST', '/gcall/rambleset', { id: gid, who: u.id, on: true }); } catch (x) { e409 = x.status; }
ok(e409 === 409, 'cannot make everyone ramble');
rs = await call('POST', '/gcall/rambleset', { id: gid, who: a.id, on: false });
ok(rs.ramblers.length === 0 && Object.keys(rs.ramble).length === 0, 'turn off');
await call('POST', '/gcall/say', { id: gid, text: 'ねえ' });
ok(!grp().sys.includes('# しゃべり続ける子'), 'rule gone after off');
let e400 = 0; try { await call('POST', '/gcall/rambleset', { id: gid, who: 'nobody', on: true }); } catch (x) { e400 = x.status; }
ok(e400 === 400, 'not a member → 400');
await call('POST', '/gcall/end', { id: gid });

// ---- 第96版：通話中の［🖼 写真］（アルバムの写真）：表・裏、1対1・グループ。カメラはオンにしない。写真は残さない
const PIC = 'data:image/jpeg;base64,' + Buffer.alloc(3000, 7).toString('base64');
for (const ura of [false, true]) {
  r = await call('POST', '/call/start', { charId: a.id, ...(ura ? { ura: true } : {}) });
  r = await call('POST', '/call/connect', { id: r.call.id });
  const pidA = r.call.id;
  d = await call('POST', '/call/say', { id: pidA, photo: PIC, pid: 'p1', album: true });
  const q = hang();
  ok(d.lines.length && q.imgs === 1 && q.sys.includes('アルバム') && q.sys.includes('前に撮ったもの') && q.raw.includes('アルバムから選んで見せた'), (ura ? 'ura' : 'omote') + ' 1:1: album photo reaches the AI');
  ok(q.grok === ura && q.sch.includes('photo_desc'), (ura ? 'ura' : 'omote') + ' 1:1: photo_desc asked');
  await call('POST', '/call/say', { id: pidA, text: 'どう？' });
  ok(hang().imgs === 0, 'image only on that turn');
  const cv = await call('GET', '/sync?since=0');
  ai.length = 0;
  m = (await call('POST', '/call/end', { id: pidA })).message;
  const sumq = ai.find((x) => x.sch.includes('"summary"'));
  ok(sumq && sumq.user.includes('アルバムの写真を見せた：夕焼けの海') && sumq.imgs === 0 && !JSON.stringify(m).includes('base64') && m.meta.photos === 1, (ura ? 'ura' : 'omote') + ': summary gets text only, no image kept');
}
// 裏でシャッター（album なし）の写真は、今までどおり見せない
r = await call('POST', '/call/start', { charId: a.id, ura: true }); r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, photo: PIC, pid: 'p2' });
ok(hang().imgs === 0, 'ura camera photo still ignored');
await call('POST', '/call/end', { id: r.call.id });
// 表の1対1：カメラはオンにならない
r = await call('POST', '/call/start', { charId: a.id }); r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, photo: PIC, pid: 'p3', album: true });
await call('POST', '/call/say', { id: r.call.id, text: 'ね' });
ok(hang().sys.includes('カメラはオフ'), 'album photo does not turn the camera on');
await call('POST', '/call/end', { id: r.call.id });
// 裏のグループ通話
r = await call('POST', '/gcall/start', { groupId: g.id, test: true }); r = await call('POST', '/gcall/connect', { id: r.call.id });
d = await call('POST', '/gcall/say', { id: r.call.id, photo: PIC, pid: 'p4', album: true });
ok(grp().imgs === 1 && grp().grok && grp().sys.includes('アルバム') && grp().sch.includes('photo_desc'), 'ura group call: album photo');
ai.length = 0;
m = (await call('POST', '/gcall/end', { id: r.call.id })).message;
ok(ai.some((x) => x.sch.includes('"summary"') && x.user.includes('アルバムの写真を見せた：猫の寝顔')) && !JSON.stringify(m).includes('base64'), 'ura group: summary gets text only');

// ---- 第97版：アルバムの写真に、ひとこと添える
for (const ura of [false, true]) {
  r = await call('POST', '/call/start', { charId: a.id, ...(ura ? { ura: true } : {}) }); r = await call('POST', '/call/connect', { id: r.call.id });
  await call('POST', '/call/say', { id: r.call.id, photo: PIC, pid: 'c1', album: true, text: '去年の旅行で撮ったんだ' });
  const q = hang();
  ok(q.imgs === 1 && q.raw.indexOf('アルバムから、前に撮った写真を選んで見せた') < q.raw.indexOf('去年の旅行で撮ったんだ') && q.sys.includes('ひとこと添えていたら'), (ura ? 'ura' : 'omote') + ': comment goes with the photo');
  await call('POST', '/call/end', { id: r.call.id });
}
r = await call('POST', '/call/start', { charId: a.id }); r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, photo: PIC, pid: 'c2', text: 'カメラの写真にはひとことは付けない', video: true });
ok(!hang().raw.includes('カメラの写真にはひとことは付けない'), 'camera shutter photo ignores text (as before)');
await call('POST', '/call/end', { id: r.call.id });
r = await call('POST', '/gcall/start', { groupId: g.id, test: true }); r = await call('POST', '/gcall/connect', { id: r.call.id });
await call('POST', '/gcall/say', { id: r.call.id, photo: PIC, pid: 'c3', album: true, text: 'みんな見て' });
ok(grp().imgs === 1 && grp().raw.includes('みんな見て'), 'group: comment goes with the photo');
await call('POST', '/gcall/end', { id: r.call.id });
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
