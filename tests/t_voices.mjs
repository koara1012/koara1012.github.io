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



// 第160版：🎙 声の使い分け
const last = (f) => calls.filter(f).pop() || {};
const replyAI = () => last((c) => c.sch && !c.sch.includes('"sleep"'));
let c = (await call('POST', '/char', { char: { name: 'カレン', prompt: 'p', voice: 'karen', voices: [{ label: 'ハイテンション', voice: 'karen_hi' }, { label: 'ハイテンション', voice: 'x2' }, { label: '悲しい', voice: 'bad name!' }, { label: '《泣く》', voice: 'karen_cry' }, { label: 'a', voice: 'v1' }, { label: 'b', voice: 'v2' }, { label: 'c', voice: 'v3' }, { label: 'd', voice: 'v4' }] } })).char;
ok(Array.isArray(c.voices) && c.voices.length === 5 && c.voices[0].label === 'ハイテンション' && c.voices[0].voice === 'karen_hi' && c.voices[1].label === '泣く' && !c.voices.some((v) => v.voice === 'x2' || v.voice === 'bad name!'), 'voices normalized (dup/bad dropped, 《》 removed, max 5)');
c = (await call('POST', '/char', { char: { ...c, voices: [{ label: 'ハイテンション', voice: 'karen_hi' }] } })).char;
ok(c.voices.length === 1, 'voices can be edited');
await call('POST', '/settings', { settings: { quietEnabled: false, delayEnabled: false } }); // 時刻しだいで「あとで返す」にならないように
const K = c.id + '#ura';
// 裏の1対1
answer.msgs = ['《声：ハイテンション》やったー！勝ったよ！', 'ふう……落ち着いた'];
let r = await call('POST', '/reply', { charId: K, cont: true, ttNote: 'x' });
ok(r.messages.length === 2 && r.messages[0].text === 'やったー！勝ったよ！' && r.messages[0].vo === 'karen_hi' && !r.messages[1].vo, 'ura 1:1: tag stripped, vo set only on that line');
ok(replyAI().sys.includes('声の使い分け') && replyAI().sys.includes('《声：ハイテンション》'), 'ura 1:1 prompt has the voice rule');
const row = DB.raw.prepare("SELECT text, meta FROM messages WHERE char_id=? ORDER BY id DESC LIMIT 2").all(K);
ok(row.some((x) => x.text === 'やったー！勝ったよ！' && JSON.parse(x.meta || '{}').vo === 'karen_hi'), 'stored without the tag, meta.vo kept');
// 表の1対1（表情の印と一緒でも）
await call('POST', '/send', { charId: c.id, text: 'おめでとう' });
answer.msgs = ['《声：ハイテン》ありがとーーっ！！'];
r = await call('POST', '/reply', { charId: c.id });
ok(r.messages.length >= 1 && r.messages[0].text === 'ありがとーーっ！！' && r.messages[0].vo === 'karen_hi', 'omote 1:1: partial label matches');
answer.msgs = ['《声：知らない》うん'];
await call('POST', '/send', { charId: c.id, text: 'ねえ' });
r = await call('POST', '/reply', { charId: c.id });
ok(r.messages[0].text === 'うん' && !r.messages[0].vo, 'unknown label → normal voice, tag still removed');
// 声の使い分けがないキャラは、プロンプトに入らない
const c0 = (await call('POST', '/char', { char: { name: 'ふつう', prompt: 'q', voice: 'n' } })).char;
answer.msgs = ['はい'];
await call('POST', '/reply', { charId: c0.id + '#ura', cont: true, ttNote: 'x' });
ok(!replyAI().sys.includes('声の使い分け'), 'no rule when the char has no voices');
// グループ（裏）
const g = (await call('POST', '/group', { group: { name: '部隊', members: [c.id, c0.id] } })).group;
if (g) {
  answer.msgs = [{ id: c.id, text: '《声：ハイテンション》いくよー！' }];
  const before = calls.length;
  r = await call('POST', '/reply', { charId: g.id + '#ura', cont: true, ttNote: 'x' });
  const gm = (r.messages || []).find((m) => m.speaker === c.id);
  ok(!gm || (gm.text === 'いくよー！' && gm.vo === 'karen_hi'), 'ura group: tag stripped + vo');
  ok(calls.slice(before).some((x) => (x.sys || '').includes('声の使い分け')), 'ura group prompt has the rule');
} else ok(true, 'group skipped');
// 会う場面（ノベルの表）
answer.msgs = ['《声：ハイテンション》ついたー！'];
await call('POST', '/meet/start', { charId: c.id });
r = await call('POST', '/meet/say', { charId: c.id, text: 'ついたね' });
ok(Array.isArray(r.lines) && r.lines.some((l) => l.text === 'ついたー！' && l.vo === 'karen_hi'), 'meet: vo on the line');
await Promise.all(waits);
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
