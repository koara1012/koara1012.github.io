// 第112版：通話の💕 甘い時間（甘やかし・ささやき・好きなところ）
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
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
let r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
const id = r.call.id;
let d = await call('POST', '/call/say', { id, love: 'amaya' });
ok(d.mode && d.mode.love === 'amaya' && hang().sys.includes('今は💕 甘やかしモード') && hang().sys.includes('説教・注意・アドバイスはしない') && hang().user.includes('甘やかしてほしい'), 'amaya on with a reply');
await call('POST', '/call/say', { id, text: '今日つかれた' });
ok(hang().sys.includes('甘やかしモード'), 'persists');
d = await call('POST', '/call/say', { id, love: 'suki' });
ok(d.mode.love === 'suki' && hang().sys.includes('好きなところモード') && hang().sys.includes('覚えていないこと・なかったことは作らない') && !hang().sys.includes('甘やかしモード。'), 'switch to suki');
d = await call('POST', '/call/say', { id, love: 'whisper' });
ok(d.mode.love === 'whisper' && hang().sys.includes('ささやきモード') && hang().sys.includes('セリフに（ささやき声で）などは書かない'), 'whisper');
ok((await call('GET', '/call?id=' + id)).call && true, 'call ok');
d = await call('POST', '/call/say', { id, love: '' });
ok(d.mode.love === '' && hang().user.includes('ささやきモードはここまで') && !hang().sys.includes('今は💕'), 'back to normal');
for (const [k, nm, w] of [['kokuhaku', '告白モード', '本気で告白'], ['letter', 'ラブレター朗読モード', '手紙'], ['dorekurai', 'どれくらい好き？モード', 'たとえ話'], ['yakusoku', 'これからの約束モード', '約束ですよ']]) { // 第134版
  d = await call('POST', '/call/say', { id, love: k });
  ok(d.mode && d.mode.love === k && hang().sys.includes('今は💕 ' + nm) && hang().sys.includes(w), 'love ' + k);
}
d = await call('POST', '/call/say', { id, love: '' });
d = await call('POST', '/call/say', { id, love: 'toriai' }); ok(!d.mode || !d.mode.love, 'toriai: not in 1:1 (第135版)');
d = await call('POST', '/call/say', { id, love: 'rush' }); ok(!d.mode || !d.mode.love, 'rush: not in 1:1');
ok(hang().sys.includes('聞き取りについて') && hang().sys.includes('一切ふれない'), 'stt rule in calls (第143版)');
d = await call('POST', '/call/say', { id, love: 'kiku' }); ok(d.mode.love === 'kiku' && hang().sys.includes('聞いてもらうモード') && hang().sys.includes('119番') && hang().sys.includes('相談はすすめず'), '1:1 kiku (第140版)');
d = await call('POST', '/call/say', { id, love: 'ryokata' }); ok(d.mode.love === 'ryokata' && hang().sys.includes('両片想い'), '1:1 ryokata');
d = await call('POST', '/call/say', { id, love: '' });
d = await call('POST', '/call/say', { id, love: 'nope' });
ok(d.lines.length >= 0 && !hang().sys.includes('今は💕'), 'unknown ignored');
await call('POST', '/call/end', { id });
// 第113版：ひいきモード＋下げる相手
r = await call('POST', '/call/start', { charId: a.id });
r = await call('POST', '/call/connect', { id: r.call.id });
const hid = r.call.id;
d = await call('POST', '/call/say', { id: hid, love: 'hiiki', rivals: '佐藤：職場の先輩。手柄を横取りする\n元カレ' });
let hs = hang().sys;
ok(d.mode.love === 'hiiki' && d.mode.rivals.length === 2 && hs.includes('性格が悪くて口も悪い子') && hs.includes('ユーザーだけは別格') && hs.includes('- 佐藤：職場の先輩。手柄を横取りする') && hs.includes('- 元カレ') && hs.includes('必ず') && hs.includes('それに比べてあんたは'), 'hiiki with rivals');
ok(hs.includes('人種・国籍・障がい') && hs.includes('暴力・脅し'), 'limits kept');
ok(hang().user.includes('私のことだけは認めてほしい') && !hang().user.includes('メモに書いた'), 'start text, no duplicate note');
let n0 = ai.length;
d = await call('POST', '/call/say', { id: hid, rivals: '佐藤：職場の先輩。手柄を横取りする\n元カレ\n田中：同期。口だけ' });
ok(ai.length === n0 + 1 && hang().user.includes('下げてほしい相手のメモに書いた：「田中」（同期。口だけ）') && !hang().user.includes('「佐藤」'), 'new rival → immediate reply about only the new one');
n0 = ai.length;
d = await call('POST', '/call/say', { id: hid, rivals: '田中：同期。口だけ' });
ok(ai.length === n0 && d.lines.length === 0 && d.mode.rivals.length === 1, 'removing only → no reply');
await call('POST', '/call/say', { id: hid, text: 'ねえ聞いて' });
ok(hang().sys.includes('- 田中：同期。口だけ') && !hang().sys.includes('佐藤'), 'list updated');
d = await call('POST', '/call/say', { id: hid, love: 'amaya' });
ok(!hang().sys.includes('下げる相手') && hang().sys.includes('甘やかしモード'), 'other mode: no rivals block');
await call('POST', '/call/end', { id: hid });
// 裏・グループでも
r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
await call('POST', '/call/say', { id: r.call.id, love: 'suki' });
ok(hang().grok && hang().sys.includes('好きなところモード'), 'ura 1:1');
await call('POST', '/call/end', { id: r.call.id });
const ug = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id] } })).group;
r = await call('POST', '/gcall/start', { groupId: ug.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
d = await call('POST', '/gcall/say', { id: r.call.id, love: 'amaya' });
ok(d.mode.love === 'amaya' && grp().sys.includes('甘やかしモード') && grp().sys.includes('みんなで（それぞれの性格らしく）'), 'group');
d = await call('POST', '/gcall/say', { id: r.call.id, love: 'toriai' });
ok(d.mode.love === 'toriai' && grp().sys.includes('取り合いモード') && grp().sys.includes('誰がいちばん'), 'group toriai (第135版)');
{ d = await call('POST', '/gcall/say', { id: r.call.id, love: 'kokai', loveWho: u.id, loveWhoName: 'ミウ' }); ok(d.mode.love === 'kokai' && grp().sys.includes('後悔と取り合いモード') && grp().sys.includes('「後悔する子」の役：ミウ'), 'kokai with chosen member (第149版)'); }
for (const [k, w2] of [['rush', 'ひとりずつ順番に'], ['uwasa', '聞いてたんですか'], ['hitome', '一目惚れ'], ['ryokata', '隠している']]) { d = await call('POST', '/gcall/say', { id: r.call.id, love: k }); ok(d.mode.love === k && grp().sys.includes(w2), 'group ' + k + ' (第136版)'); }
await call('POST', '/gcall/end', { id: r.call.id });
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
