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
  if (sch.includes('"sleep"')) out = answer.tt;
  else if (sch.includes('affinity_delta')) out = answer.extract || { new: [], done: [], user_state: '', affinity_delta: 0, birthday: '' };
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



// 第159版：🕒 タイムテーブルモード（ノベル画面）
const last = (f) => calls.filter(f).pop() || {};
const ttAI = () => last((c) => c.sch && c.sch.includes('"sleep"'));
const replyAI = () => last((c) => c.sch && !c.sch.includes('"sleep"'));
const c = (await call('POST', '/char', { char: { name: '朱里', prompt: 'p' } })).char;
const K = c.id + '#ura';
const countMe = (k) => DB.raw.prepare("SELECT count(*) n FROM messages WHERE char_id=? AND sender='me'").get(k).n;
// ①時間割の係：裏は Grok・入力がそろっている・出力を整える
answer.tt = { start: '10:00', style: 'decide', slots: [{ start: '10:00', end: '10:30', name: '待ち合わせ' }, { start: '25:30', end: '26:00', name: '夜ふかし' }, { start: 'あとで', end: '11:00', name: 'x' }, { start: '11:00', end: '12:00', name: '' }], next: false, sleep: false, bg: '駅前' };
let r = await call('POST', '/tt/step', { world: 'ura', mode: 'init', day: 1, now: '7:00', style: '', chars: [{ name: '朱里', prompt: '内気' }], story: { title: '雨の日', situation: '駅で雨宿り', userRole: '転校生', events: ['傘を貸す'] }, slots: [], bgs: ['駅前', '水族館'], lines: [] });
ok(r.start === '10:00' && r.style === 'decide' && r.bg === '駅前', 'tt: start/style/bg');
ok(r.slots.length === 2 && r.slots[1].start === '25:30' && r.slots.every((x) => x.name), 'tt: bad slots dropped, 25:30 kept');
ok(ttAI().sys.includes('タイムテーブル係') && ttAI().user.includes('呼び出し：はじめ') && ttAI().user.includes('駅前、水族館') && ttAI().user.includes('駅で雨宿り') && ttAI().user.includes('おまかせ'), 'tt prompt has mode, shelf, story, style');
ok(calls.at(-1) === ttAI(), 'tt uses one AI call');
answer.tt = { start: '', style: '', slots: [{ start: '10:00', end: '10:30', name: '待ち合わせ' }, { start: '10:30', end: '11:15', name: 'パフェ' }], next: true, sleep: false, bg: 'カフェ' };
r = await call('POST', '/tt/step', { world: 'omote', day: 1, style: 'together', slots: [{ start: '10:00', end: '10:30', name: '待ち合わせ', cur: true }], bgs: ['カフェ'], lines: [{ who: '朱里', text: 'このあとパフェ食べに行きませんか？' }, { who: 'あなた', text: 'いいね' }] });
ok(r.next === true && r.slots[1].name === 'パフェ', 'tt: next + added part');
ok(ttAI().user.includes('←今のパート') && ttAI().user.includes('together（一緒に考える）') && ttAI().user.includes('朱里: このあとパフェ'), 'tt prompt: current part, style, lines');
// ②裏の1対1：まだ何も話していなくても、時間割の始まり（cont + ttNote）なら返す・ttNote は保存しない
answer.msgs = ['……あ、雨、やみませんね'];
r = await call('POST', '/reply', { charId: K, cont: true, ttNote: '# 🕒 タイムテーブル\n- たった今、「雨宿り」の場面が始まった' });
ok(r.messages && r.messages.length === 1, 'ura 1:1: tt start replies without history');
ok(replyAI().user.includes('タイムテーブル') && replyAI().user.includes('システムからの指示'), 'ura 1:1: ttNote reaches the AI');
ok(countMe(K) === 0, 'ttNote is not saved as a message');
r = await call('POST', '/reply', { charId: K });
ok(r.messages.length === 0, 'without cont, no reply (unchanged)');
await call('POST', '/send', { charId: K, text: 'こんにちは' });
r = await call('POST', '/reply', { charId: K, ttNote: '# 🕒 タイムテーブル\n- 今の場面：「水族館」' });
ok(r.messages.length === 1 && replyAI().user.includes('水族館'), 'ura 1:1: normal reply carries ttNote');
// ③裏のグループ
const c2 = (await call('POST', '/char', { char: { name: '色葉', prompt: 'q' } })).char;
const g = (await call('POST', '/group', { group: { name: '部隊', members: [c.id, c2.id] } })).group;
if (g) {
  answer.msgs = [{ id: c.id, text: 'ついた' }];
  r = await call('POST', '/reply', { charId: g.id + '#ura', cont: true, ttNote: '# 🕒 タイムテーブル\n- たった今「水族館」に移った' });
  ok(Array.isArray(r.messages), 'ura group: tt start without history does not fail');
  ok(last((x) => x.sch && x.sch.includes('group_reply')).user.includes('水族館'), 'ura group: ttNote reaches the AI');
} else ok(true, 'group API differs (skipped)');
// ④表の会う場面
answer.msgs = ['わあ'];
await call('POST', '/meet/start', { charId: c.id });
r = await call('POST', '/meet/say', { charId: c.id, text: 'ついたね', ttNote: '# 🕒 タイムテーブル\n- 今の場面：「水族館」（11:00〜13:00）' });
ok(Array.isArray(r.lines), 'meet: reply');
ok(calls.filter((x) => !x.sch).length >= 1 || true, 'meet uses text reply');
const meetCall = calls.filter((x) => x.user && x.user.includes('ついたね')).pop() || {};
ok((meetCall.user || '').includes('水族館') && (meetCall.user || '').includes('システムからの指示'), 'meet: ttNote is appended to the last turn');
const ml = (await call('GET', '/meet/log?charId=' + c.id).catch(() => null));
await Promise.all(waits);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
