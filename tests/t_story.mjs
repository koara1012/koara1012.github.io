// 第100版：グループ通話のストーリーモード（お話の保存・出来事を5〜6回ごとに進める・その場にいる前提・確かめ方・記憶に残さない・続きから）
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
// ①お話を保存・一覧・書き直し・消す
let st = (await call('POST', '/story', { story: { title: '屋上で雨宿り', userName: 'ハルト', userRole: '転校生', situation: '放課後の屋上でお菓子を食べている', events: '1. 雨が降り出す\n・傘を忘れたと言う\n\n停電する', rels: { [a.id]: '幼なじみ', [b.id]: 'クラスの委員長', 'bad id!': 'x' } } })).story;
ok(st.id.startsWith('st') && st.events.length === 3 && st.events[0] === '雨が降り出す' && st.events[1] === '傘を忘れたと言う' && st.rels[a.id] === '幼なじみ' && !st.rels['bad id!'], 'story saved (events split, bullets removed)');
const st2 = (await call('POST', '/story', { story: { ...st, id: '', title: '屋上（コピー）' } })).story;
let l = (await call('GET', '/stories')).stories;
ok(l.length === 2 && l[0].id === st2.id && st2.id !== st.id, 'list newest first, copy is a new story');
await call('DELETE', '/story?id=' + st2.id);
ok((await call('GET', '/stories')).stories.length === 1, 'delete');
// ②表のグループ通話：全員出る・その場にいる・関係・あなたの名前
const og = (await call('POST', '/ogroup', { group: { name: 'テニス部', members: [a.id, b.id], lateJoin: true } })).group;
let r = await call('POST', '/gcall/start', { groupId: og.id, story: st.id });
ok(r.call.members.length === 2 && r.call.story && r.call.story.total === 3 && r.call.story.step === 0 && r.ringMs === 3000, 'story call: everyone joins');
r = await call('POST', '/gcall/connect', { id: r.call.id });
const id = r.call.id;
let s = grp().sys;
ok(s.includes('ストーリーモード') && s.includes('これは電話・通話ではない') && s.includes('放課後の屋上') && s.includes('「ハルト」') && s.includes('転校生') && s.includes('朱里とユーザーの関係：幼なじみ') && s.includes('美羽とユーザーの関係：クラスの委員長'), 'prompt: in person, situation, name, relations');
ok(s.includes('物語が始まったところ') && s.includes('まだ次の出来事（「雨が降り出す」）は起こさない') && !grp().sch.includes('story_event') && grp().user.includes('物語が始まった'), 'opening: no event yet');
// ③5〜6回の雑談のあと、出来事を起こす番が来る
let turns = 0, due = 0;
for (let i = 0; i < 8; i++) { r = await call('POST', '/gcall/say', { id, text: i % 2 ? '' : 'うん' }); turns++; if (grp().sch.includes('story_event')) { due = turns; break; } }
ok(due >= 4 && due <= 5 && grp().sys.includes('次の出来事「雨が降り出す」を自然に起こす'), 'event due after 5-6 batches (turn ' + due + ')');
ok(r.story.step === 1, 'event happened → step 1');
s = (r = await call('POST', '/gcall/say', { id, text: '濡れちゃったね' }), grp().sys);
ok(s.includes('1. 雨が降り出す（もう起きた）') && s.includes('2. 傘を忘れたと言う（次）') && s.includes('まだ次の出来事') && r.story.step === 1, 'after event: chat again, next one listed');
// AI が起こさなかったら、次の番も起こす指示のまま
SE.v = false;
for (let i = 0; i < 8 && !grp().sch.includes('story_event'); i++) r = await call('POST', '/gcall/say', { id, text: '' });
ok(grp().sch.includes('story_event') && r.story.step === 1, 'AI did not do the event → not advanced');
SE.v = true; r = await call('POST', '/gcall/say', { id, text: '' });
ok(r.story.step === 2 && grp().sch.includes('story_event'), 'next turn still due → advanced');
// ④確かめ（会っている前提）
await call('POST', '/gcall/say', { id, text: '', check: 'ask' });
s = grp().sys;
ok(s.includes('ぼーっとしている') && s.includes('気絶') && !s.includes('もしもし？　聞こえてますか？') && !grp().sch.includes('story_event'), 'idle ask: dozing/fainted, not phone');
const before = (await call('GET', '/call?id=' + id)).call.story.step;
await call('POST', '/gcall/say', { id, text: '', check: 'bye' });
ok(grp().sys.includes('眠ってしまったか、気を失った') && (await call('GET', '/call?id=' + id)).call.story.step === before, 'idle bye: asleep/fainted, step not counted');
// ⑤終わる：記憶に残さない・記録と続き
const msg = (await call('POST', '/gcall/end', { id, by: 'idle' })).message;
ok(msg.meta.story && msg.meta.story.title === '屋上で雨宿り' && msg.meta.story.step === 2 && msg.meta.log, 'record has story progress');
ok(!(await call('GET', '/ogroup/memory?id=' + og.id)).memory.length, 'no group memory from story');
const lg = (await call('GET', `/gcall/log?group=${og.id}&id=${msg.id}`)).log;
ok(lg.story && lg.story.step === 2 && lg.story.events.length === 3, 'log keeps story state');
// ⑥続きから：お話を書き直しても、写しの続き
await call('POST', '/story', { story: { ...st, events: ['まったく別の出来事'] } });
r = await call('POST', '/gcall/start', { groupId: og.id, from: msg.id });
ok(r.call.story && r.call.story.step === 2 && r.call.story.total === 3, 'resume: same step');
r = await call('POST', '/gcall/connect', { id: r.call.id });
s = grp().sys;
ok(s.includes('前回の続きから再開する') && s.includes('3. 停電する') && !s.includes('まったく別の出来事') && grp().user.includes('物語を再開'), 'resume prompt');
// 最後の出来事のあとはアドリブ
const id2 = r.call.id;
for (let i = 0; i < 9 && !grp().sch.includes('story_event'); i++) r = await call('POST', '/gcall/say', { id: id2, text: '' });
r = await call('POST', '/gcall/say', { id: id2, text: 'これからどうする？' });
ok(r.story.step === 3 && grp().sys.includes('全部起きた。ここからはアドリブ') && !grp().sch.includes('story_event'), 'after all events: ad-lib');
await call('POST', '/gcall/end', { id: id2 });
// ⑦裏のグループ（Grok）・しゃべり続ける子は付かない
const ug = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id], ramblers: [{ id: u.id, topic: '雑学' }] } })).group;
r = await call('POST', '/gcall/start', { groupId: ug.id, story: st.id });
ok(!r.call.ramblers && r.call.members.length === 2, 'ura story: no ramblers, everyone');
r = await call('POST', '/gcall/connect', { id: r.call.id });
ok(grp().grok && grp().sys.includes('ストーリーモード') && grp().sys.includes('アカリとユーザーの関係：幼なじみ'), 'ura story uses Grok, relation by ura name');
await call('POST', '/gcall/end', { id: r.call.id });
// ふつうのグループ通話には付かない
r = await call('POST', '/gcall/start', { groupId: og.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
ok(!r.call.story && !grp().sys.includes('ストーリーモード'), 'normal call unaffected');
await call('POST', '/gcall/end', { id: r.call.id });
// ⑧第109版：途中で、これから起こる出来事を足す・書き直す
SE.v = true;
r = await call('POST', '/gcall/start', { groupId: og.id, story: st.id });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const id3 = r.call.id;
let sd = (await call('POST', '/gcall/story', { id: id3 })).story;
ok(sd.step === 0 && sd.done.length === 0 && sd.upcoming.length === st.events.length || sd.upcoming.length >= 1, 'read story in call');
sd = (await call('POST', '/gcall/story', { id: id3, upcoming: ['隕石が落ちてくる', '', '屋上に閉じ込められる'] })).story;
ok(sd.upcoming.length === 2 && sd.upcoming[0] === '隕石が落ちてくる', 'edit upcoming (blank removed)');
await call('POST', '/gcall/say', { id: id3, text: 'ねえ' });
ok(grp().sys.includes('1. 隕石が落ちてくる（次）') && grp().sys.includes('2. 屋上に閉じ込められる') && grp().sys.includes('まだ次の出来事'), 'prompt uses edited events');
const r2 = await call('POST', '/gcall/story', { id: id3, upcoming: ['隕石が落ちてくる', '屋上に閉じ込められる'], now: true });
await call('POST', '/gcall/say', { id: id3, text: 'それで？' });
ok(grp().sys.includes('次の出来事「隕石が落ちてくる」を自然に起こす') && r2.call.story.total === 2, 'now: happens next reply');
sd = (await call('POST', '/gcall/story', { id: id3 })).story;
ok(sd.step === 1 && sd.done[0] === '隕石が落ちてくる', 'done list');
// 終わった出来事は書き直せない・アドリブ中に足すとまた進む
sd = (await call('POST', '/gcall/story', { id: id3, upcoming: [] })).story;
ok(sd.done.length === 1 && sd.upcoming.length === 0, 'cleared upcoming keeps done');
await call('POST', '/gcall/say', { id: id3, text: 'ふう' });
ok(grp().sys.includes('全部起きた。ここからはアドリブ'), 'ad-lib after clearing');
sd = (await call('POST', '/gcall/story', { id: id3, upcoming: ['雷が鳴る'], save: true })).story;
await call('POST', '/gcall/say', { id: id3, text: '' });
ok(grp().sys.includes('2. 雷が鳴る（次）') && !grp().sys.includes('全部起きた'), 'adding during ad-lib resumes events');
ok((await call('GET', '/stories')).stories.find((x) => x.id === st.id).events.join('/') === '隕石が落ちてくる/雷が鳴る', 'save to story list');
await call('POST', '/gcall/end', { id: id3 });
try { await call('POST', '/gcall/story', { id: id3 }); ok(false, 'ended'); } catch (e) { ok(e.status === 404, 'ended call → 404'); }
try { await call('POST', '/gcall/start', { groupId: og.id, story: 'stnope1' }); ok(false, 'missing story'); } catch (e) { ok(e.status === 404, 'missing story → 404'); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
