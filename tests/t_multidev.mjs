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
  else if (sch.includes('"hangup"')) out = { messages: ['もしもし'], hangup: false, ...(sch.includes('wake') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: answer.summary || '駅前のカフェでケーキを食べて、テニスの話をした。' };
  else if (sch.includes('"score"')) out = { score: answer.jealous ?? 90 };
  else if (sch.includes('keywords')) out = { keywords: ['料理'] };
  else if (sch.includes('scores')) out = { scores: [] };
  else if (sch.includes('"text"')) out = { text: 'つぶやき' };
  else { out = { messages: answer.msgs || ['返事'] }; for (const k of ['used_news', 'retract']) if (sch.includes(k)) out[k] = answer[k] ?? -1; for (const k of ['photo', 'photo_edit']) if (sch.includes(k)) out[k] = answer[k] ?? ''; for (const k of ['meet_status', 'meet_date', 'meet_time', 'meet_place']) if (sch.includes(k)) out[k] = (answer.meet || {})[k.slice(5)] ?? ''; }
  const t = JSON.stringify(out);
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: t } }] } : { candidates: [{ content: { parts: [{ text: t }] } }] }));
};



// 第98版：2台の iPhone で使う（返事を二重に作らない・着信は最初に出た iPhone だけ・設定の控えは iPhone ごと）
const nGen = () => calls.filter((c) => c.sch && c.sch.includes('messages') && !c.sch.includes('hangup')).length;
const c = (await call('POST', '/char', { char: { name: '朱里', prompt: 'p', voice: 'akari' } })).char;
const K = c.id + '#ura';
answer.msgs = ['……はい'];
// ①同時に2台から /reply → 作るのは1回だけ
await call('POST', '/send', { charId: K, text: 'こんばんは' });
let n0 = nGen();
const [r1, r2] = await Promise.all([call('POST', '/reply', { charId: K }), call('POST', '/reply', { charId: K })]);
await Promise.all(waits);
ok(nGen() - n0 === 1, 'ura: one generation for two devices');
ok([r1, r2].filter((r) => r.messages.length).length === 1 && [r1, r2].some((r) => r.busy || !r.messages.length), 'one gets the reply, the other busy/empty');
ok(DB.raw.prepare("SELECT count(*) n FROM messages WHERE char_id=? AND sender='char'").get(K).n === 1, 'only one reply saved');
ok(!DB.raw.prepare("SELECT k FROM kv WHERE k LIKE 'lk:%'").get(), 'lock released');
// あとから来た1台は、もう返事があるので何もしない
n0 = nGen();
const r3 = await call('POST', '/reply', { charId: K });
ok(!r3.messages.length && nGen() === n0, 'late device: nothing to do');
// ②グループも
const g = (await call('POST', '/group', { group: { name: '部活', members: [c.id], synopsis: 'コート' } })).group;
answer.msgs = [{ who: '朱里', text: 'では' }];
await call('POST', '/send', { charId: g.id + '#ura', text: 'みんな' });
n0 = nGen();
await Promise.all([call('POST', '/reply', { charId: g.id + '#ura' }), call('POST', '/reply', { charId: g.id + '#ura' })]);
await Promise.all(waits);
ok(nGen() - n0 === 1, 'group: one generation');
// ③古い鍵（2分より前）は外れる
DB.raw.prepare("INSERT INTO kv (k,v) VALUES (?,?)").run('lk:rep:' + K, String(Date.now() - 3 * 60000));
answer.msgs = ['うん'];
await call('POST', '/send', { charId: K, text: 'ねえ' });
const r4 = await call('POST', '/reply', { charId: K });
ok(r4.messages.length === 1, 'stale lock is cleared');
// 鍵がかかっているあいだは busy
DB.raw.prepare("INSERT INTO kv (k,v) VALUES (?,?)").run('lk:rep:' + K, String(Date.now()));
await call('POST', '/send', { charId: K, text: 'もう一回' });
const r5 = await call('POST', '/reply', { charId: K });
ok(r5.busy === true && !r5.messages.length, 'locked → busy');
DB.raw.prepare("DELETE FROM kv WHERE k LIKE 'lk:%'").run();
// ④着信：最初に出た iPhone だけ
await call('POST', '/mc/test', { who: 'pick', charId: c.id, force: true });
let ring = (await call('GET', '/sync?since=0')).calls.find((x) => x.status === 'ringing');
ok(ring, 'ringing');
let a1 = await call('POST', '/call/answer', { id: ring.id, dev: 'dev-aaaa1111' });
ok(a1.call.status === 'active', 'device A answered');
let e = ''; try { await call('POST', '/call/answer', { id: ring.id, dev: 'dev-bbbb2222' }); } catch (x) { e = x.message; }
ok(/もう一方の iPhone で出ています/.test(e), 'device B cannot answer the same call');
const a2 = await call('POST', '/call/answer', { id: ring.id, dev: 'dev-aaaa1111' });
ok(a2.again === true, 'device A retry is fine');
const a3 = await call('POST', '/call/answer', { id: ring.id });
ok(a3.again === true, 'old app (no dev) still works');
await call('POST', '/call/end', { id: ring.id });
// ⑤設定の控えは iPhone ごと
await call('POST', '/device/prefs', { prefs: { 'sleep.min': 10 }, dev: 'dev-aaaa1111', name: 'いつもの' });
await call('POST', '/device/prefs', { prefs: { 'sleep.min': 25, 'chat.token': 'x' }, dev: 'dev-bbbb2222', name: '予備' });
const list = (await call('GET', '/device/prefs?list=1')).devices;
ok(list.length === 2 && list[0].name === '予備' && list[1].name === 'いつもの', 'list of devices (newest first)');
ok((await call('GET', '/device/prefs?dev=dev-aaaa1111')).prefs['sleep.min'] === 10 && (await call('GET', '/device/prefs?dev=dev-bbbb2222')).prefs['sleep.min'] === 25, 'each device keeps its own');
ok(!('chat.token' in (await call('GET', '/device/prefs?dev=dev-bbbb2222')).prefs), 'secrets still refused');
await call('POST', '/device/prefs', { prefs: { 'sleep.min': 5 } });
ok((await call('GET', '/device/prefs')).prefs['sleep.min'] === 5 && (await call('GET', '/device/prefs?list=1')).devices.length === 3, 'old app still works (listed as old)');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
