import W, * as X from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); if (p.startsWith('/img')) return r; const d = await r.json(); if (!r.ok) throw new Error(p + ' ' + JSON.stringify(d)); return d; };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const calls = []; let answer = {}; let imgCalls = 0;
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
let lastUrl = '';
globalThis.fetch = async (u, i) => {
  u = String(u); if (!u.includes('open-meteo') && !u.includes('news.google')) lastUrl = u;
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
  if (sch.includes('"pass"')) out = answer.prep;
  else if (sch.includes('"end"') && sch.includes('"lines"')) out = answer.talk;
  else if (sch.includes('"sleep"')) out = answer.tt;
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




// 第162版：🏫 基地を歩く（/kichi/prep・/kichi/talk）
const last = (f) => calls.filter(f).pop() || {};
const a = (await call('POST', '/char', { char: { name: '朱里', prompt: '内気で敬語。一人称は私' } })).char;
const b = (await call('POST', '/char', { char: { name: 'るか', prompt: '元気' } })).char;
answer.prep = { npcs: [
  { id: a.id, pass: ['……おはようございます', 'いい天気ですね……', 'あ、どうも', '4つめ'], greet: '……あ', talk1: ['今日も、がんばりましょう……'], title: '朝の散歩', light: ['少し歩きませんか', 'ちょっとだけ、お話しませんか？'] },
  { id: b.id, pass: ['やっほー'], greet: 'おっす', talk1: ['元気？', 'またね', '3つめ'], title: 'x', light: ['y'] },
  { id: 'nobody', pass: ['x'], greet: '', talk1: [], title: '', light: [] } ] };
let r = await call('POST', '/kichi/prep', { slot: '午前01', time: '9:00', chars: [a.id, b.id, 'ghost'], kouryu: [a.id] });
ok(Object.keys(r.npcs).length === 2 && r.npcs[a.id] && r.npcs[b.id], 'prep: only known chars');
ok(r.npcs[a.id].pass.length === 2 && r.npcs[a.id].title === '朝の散歩' && r.npcs[a.id].light.length === 2, 'prep: pass max 2, kouryu has title/light');
ok(r.npcs[b.id].talk1.length === 2 && !('title' in r.npcs[b.id]), 'prep: talk1 max 2, no kouryu fields for others');
const pa = last((c) => c.sch && c.sch.includes('"pass"'));
ok(pa.sys.includes('基地') && pa.user.includes('午前01') && pa.user.includes('内気で敬語') && pa.user.includes('【交流あり】') && pa.user.split('【交流あり】').length === 2, 'prep prompt: slot, persona, kouryu mark once');
// 第166版：AI が id を書き換えて返しても拾う（名前・順番）
answer.prep = { npcs: [{ id: '朱里', pass: ['a'], greet: '', talk1: ['b'] }, { id: 'x2', pass: ['c'], greet: '', talk1: ['d'] }] };
r = await call('POST', '/kichi/prep', { chars: [a.id, b.id], kouryu: [] });
ok(r.npcs[a.id].pass[0] === 'a' && r.npcs[b.id].pass[0] === 'c', 'prep: id mismatch → matched by name / order');
r = await call('POST', '/kichi/prep', { chars: [] });
ok(Object.keys(r.npcs).length === 0, 'prep: empty');
answer.talk = { lines: ['……そう、なんですね', '2', '3', '4', '5'], choices: ['うん', 'どうして？', 'そうかも', '4'], end: false };
r = await call('POST', '/kichi/talk', { id: a.id, title: '朝の散歩', slot: '午前01', turn: 2, hist: [{ who: 'char', text: 'ちょっとだけ、お話しませんか？' }, { who: 'me', text: 'いいよ' }] });
ok(r.lines.length === 4 && r.choices.length === 3 && r.end === false, 'talk: trims lines/choices');
const ta = last((c) => c.sch && c.sch.includes('"end"'));
ok(ta.user.includes('朝の散歩') && ta.user.includes('ユーザー: いいよ') && ta.user.includes('朱里: ちょっとだけ') && ta.user.includes('まだ始まったばかり'), 'talk prompt: title and history');
await call('POST', '/kichi/talk', { id: a.id, title: 't', turn: 7, hist: [] });
ok(last((c) => c.sch && c.sch.includes('"end"')).user.includes('締めくくって'), 'talk: wrap up after many turns');
// 第164版：場所
await call('POST', '/kichi/prep', { place: '学舎', chars: [a.id] });
ok(last((c) => c.sch && c.sch.includes('"pass"')).user.includes('基地の学舎'), 'prep: place');
await call('POST', '/kichi/prep', { chars: [a.id] });
ok(last((c) => c.sch && c.sch.includes('"pass"')).user.includes('カフェテリア'), 'prep: default MainStreet');
// 第163版：AIを選ぶ・シナリオ・選択肢モード・次へ
const n0 = calls.length;
await call('POST', '/kichi/prep', { ai: 'grok', slot: '夕方', chars: [a.id], kouryu: [a.id], scenario: { title: '文化祭の準備', text: '1. 看板を作る 2. 夜に完成', done: ['看板'] } });
const gp = calls.slice(n0).find((c) => c.sch && c.sch.includes('"pass"'));
ok(gp && gp.user.includes('シナリオ「文化祭の準備」') && gp.user.includes('済んだ交流：看板') && gp.user.includes('今の段階に合わせる'), 'prep: scenario in prompt');
ok(JSON.stringify(calls.slice(n0)).length > 0 && lastUrl.includes('x.ai'), 'prep: ai=grok uses Grok');
await call('POST', '/kichi/prep', { ai: 'gemini', chars: [a.id] });
ok(!lastUrl.includes('x.ai'), 'prep: ai=gemini uses Gemini');
await call('POST', '/kichi/talk', { id: a.id, title: 't', turn: 1, hist: [], wantChoices: true, cont: true, scenario: { title: 'S', text: 'ながれ' } });
const tl = last((c) => c.sch && c.sch.includes('"end"'));
ok(tl.user.includes('選択肢モード') && tl.user.includes('続きを待っている') && tl.user.includes('シナリオ「S」'), 'talk: choices mode, continue, scenario');
let e = ''; try { await call('POST', '/kichi/talk', { id: 'nope' }); } catch (x) { e = x.message; }
ok(e.includes('見つかりません'), 'talk: unknown char 404');
await Promise.all(waits);
if (fails) { console.log(fails + ' FAIL'); process.exit(1); }
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
