import W, * as X from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); if (p.startsWith('/img')) return r; const d = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(d)); return d; };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const calls = []; let answer = {}; let imgCalls = 0;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (u.startsWith('https://api.open-meteo.com/')) return new Response(JSON.stringify({ current: { temperature_2m: 18.2, weather_code: 61 }, daily: { weather_code: [63, 3], temperature_2m_max: [20, 22], temperature_2m_min: [14, 15], precipitation_probability_max: [80, 20] } }));
  if (u.startsWith('https://news.google.com/')) return new Response('<rss></rss>');
  if (u.includes('-image')) { imgCalls++; const b = JSON.parse(i.body); calls.push({ image: true, prompt: b.contents[0].parts.map(p => p.text || '[img]').join('|') }); return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: PNG } }] } }] })); }
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text;
  const parts = grok ? body.messages.slice(1) : body.contents;
  const user = grok ? parts.map(m => typeof m.content === 'string' ? m.content : m.content.map(c => c.text || '[IMG]').join('|')).join('\n') : parts.map(c => c.parts.map(p => p.text || '[IMG]').join('|')).join('\n');
  const sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  calls.push({ sys, user, sch });
  let out;
  if (sch.includes('affinity_delta')) out = answer.extract || { new: [], done: [], user_state: '', affinity_delta: 0, birthday: '' };
  else if (sch.includes('story_finished')) out = answer.daily || { mood: 'ご機嫌', mood_reason: '晴れたから', today: 'ブリヌイを焼く', diary: '本を読んだ', story_title: '', story_update: '', story_finished: false, busy: 20 };
  else if (sch.includes('group_reply')) out = { messages: answer.msgs };
  else if (sch.includes('novel_choices') || sch.includes('"choices"')) out = { choices: answer.choices || [] };
  else if (sch.includes('"summary"')) out = { summary: answer.summary || '駅前のカフェでケーキを食べて、テニスの話をした。' };
  else if (sch.includes('"score"')) out = { score: answer.jealous ?? 90 };
  else if (sch.includes('keywords')) out = { keywords: ['料理'] };
  else if (sch.includes('scores')) out = { scores: [] };
  else if (sch.includes('"text"')) out = { text: 'つぶやき' };
  else { out = { messages: answer.msgs || ['返事'] }; for (const k of ['used_news', 'retract']) if (sch.includes(k)) out[k] = answer[k] ?? -1; for (const k of ['photo', 'photo_edit']) if (sch.includes(k)) out[k] = answer[k] ?? ''; for (const k of ['meet_status', 'meet_date', 'meet_time', 'meet_place']) if (sch.includes(k)) out[k] = (answer.meet || {})[k.slice(5)] ?? ''; }
  const t = JSON.stringify(out);
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: t } }] } : { candidates: [{ content: { parts: [{ text: t }] } }] }));
};



// 第90版：ノベル画面の選択肢モード・勉強会
const last = (f) => calls.filter(f).pop() || {};
const replyAI = () => last((c) => c.sch && c.sch.includes('messages'));
const choAI = () => last((c) => c.sch && c.sch.includes('"choices"'));
const c = (await call('POST', '/char', { char: { name: '朱里', prompt: 'p' } })).char;
const K = c.id + '#ura';
const countMe = (k) => DB.raw.prepare("SELECT count(*) n FROM messages WHERE char_id=? AND sender='me'").get(k).n;
// ①選択肢：裏は Grok、4つまで・番号は外す・保存しない
answer.choices = ['A. ありがとう', '（そっと手を握る）', 'ありがとう', 'からかう', '5つめ'];
const n0 = DB.raw.prepare('SELECT count(*) n FROM messages').get().n;
let r = await call('POST', '/novel/choices', { charId: K, world: 'ura', kind: 'talk', lines: [{ who: '朱里', text: '……来てくださったんですね' }] });
ok(r.choices.join('|') === 'ありがとう|（そっと手を握る）|からかう|5つめ', 'choices: 4, numbering removed, deduped');
ok(choAI().sys.includes('ノベルゲームの選択肢') && choAI().user.includes('朱里: ……来てくださったんですね'), 'choices prompt has the lines');
ok(calls.at(-1) === choAI() && DB.raw.prepare('SELECT count(*) n FROM messages').get().n === n0, 'choices are not saved');
r = await call('POST', '/novel/choices', { world: 'ura', lines: [] });
ok(r.choices.length === 0, 'no lines → no choices (no AI call)');
// ②勉強会の4択：答えの候補の係・内容が入る
answer.choices = ['y = 2x + 1', 'y = x + 2', 'y = 2x', 'y = x'];
r = await call('POST', '/novel/choices', { charId: c.id, world: 'omote', kind: 'study', study: { subject: '中学の数学・一次関数', four: true }, lines: [{ who: '朱里', text: '傾き2、切片1の式は……？' }] });
ok(r.choices.length === 4 && choAI().sys.includes('正解はちょうど1つ') && choAI().sys.includes('中学の数学・一次関数'), 'study choices prompt');
// ③止めているときは作らない
await call('POST', '/settings', { settings: { uraPaused: true } });
r = await call('POST', '/novel/choices', { charId: K, world: 'ura', lines: [{ who: '朱里', text: 'x' }] });
ok(r.paused === true && r.choices.length === 0, 'ura paused → no choices');
await call('POST', '/settings', { settings: { uraPaused: false } });
// ④勉強会：裏の1対1に「今は勉強会」が伝わる（保存しない）
answer.msgs = ['じゃあ、一問目です……'];
await call('POST', '/send', { charId: K, text: '【状況・指示】今から勉強会を始める。内容は「英単語」。' });
const me1 = countMe(K);
await call('POST', '/reply', { charId: K, study: { subject: '英単語・中2', four: true } });
ok(replyAI().user.includes('今は勉強会の時間。内容：英単語・中2') && replyAI().user.includes('4つの選択肢から選べる問題'), 'ura 1:1 gets study note (four)');
ok(countMe(K) === me1, 'study note is not saved as a message');
await call('POST', '/send', { charId: K, text: 'apple' });
await call('POST', '/reply', { charId: K, study: { subject: '英単語・中2' } });
ok(replyAI().user.includes('今は勉強会の時間') && !replyAI().user.includes('4つの選択肢から選べる問題'), 'study without four');
await call('POST', '/send', { charId: K, text: 'ふつうの話' });
await call('POST', '/reply', { charId: K });
ok(!replyAI().user.includes('今は勉強会'), 'no study → no note');
await call('POST', '/reply', { charId: K, cont: true, study: { subject: '英単語' } });
ok(replyAI().user.includes('今は勉強会') && replyAI().user.includes('何も言わずに見守っている'), 'cont + study');
// ⑤グループ：先生役
const g = (await call('POST', '/group', { group: { name: '部活', members: [c.id], synopsis: 'コート' } })).group;
answer.msgs = [{ who: '朱里', text: 'では……' }];
await call('POST', '/send', { charId: g.id + '#ura', text: 'よろしく' });
await call('POST', '/reply', { charId: g.id + '#ura', study: { subject: '歴史' } });
ok(replyAI().user.includes('誰かが先生役') && replyAI().user.includes('内容：歴史'), 'group gets study note');
// ⑥会う場面
answer.msgs = ['あ……来てくださったんですね'];
await call('POST', '/settings', { settings: { meetFeature: true } });
await call('POST', '/meet/start', { charId: c.id });
await call('POST', '/meet/say', { charId: c.id, text: '勉強しよう', study: { subject: '化学' } });
ok(replyAI().user.includes('今は勉強会の時間。内容：化学'), 'meet gets study note');
const lg = (await call('POST', '/meet/start', { charId: c.id })).log || [];
ok(!lg.some((m) => /今は勉強会/.test(m.text)), 'meet log does not keep the note');
await call('POST', '/meet/say', { charId: c.id, text: 'ふつう' });
ok(!replyAI().user.includes('今は勉強会'), 'meet without study');
// ⑦変な study は無視
await call('POST', '/send', { charId: K, text: 'x' });
await call('POST', '/reply', { charId: K, study: { subject: '   ' } });
ok(!replyAI().user.includes('今は勉強会'), 'empty subject ignored');
await Promise.all(waits);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
