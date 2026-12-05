// 第94版：Grok の今のモデルが 500/502/503/504 を3回続けて返したら、予備のモデル（grok-4-fast-non-reasoning）に替えて返事を作る（2026-12-05 裏のグループ通話で grok-4.7 が 503）
import W, * as X from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const ctx = { waitUntil: () => {} };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return r.json(); };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const ST = globalThis.setTimeout; globalThis.setTimeout = (f, ms) => ST(f, Math.min(ms, 5)); // 待ちは短く
let seen = [], down = new Set(['grok-4.7']), code = 503;
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('x.ai')) return new Response('{}', { status: 404 });
  const b = JSON.parse(i.body); seen.push({ model: b.model, effort: b.reasoning_effort });
  if (down.has(b.model)) return new Response(JSON.stringify({ error: 'Service temporarily unavailable. The model did not respond to this request.' }), { status: code });
  return new Response(JSON.stringify({ model: b.model, choices: [{ message: { content: JSON.stringify({ messages: ['……はい'] }) }, finish_reason: 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }));
};
const contents = [{ role: 'user', parts: [{ text: 'もしもし' }] }];
const sch = { type: 'object', properties: { messages: { type: 'array', items: { type: 'string' } } }, required: ['messages'] };
await call('GET', '/sync?since=0'); // 表を作っておく
// ①503 が続く → 3回目のあとで予備に替える
let t = await X.grokText(env, 'grok-4.7', 'sys', contents, sch, 'x', { world: 'ura' });
ok(JSON.parse(t).messages[0] === '……はい', 'reply made');
ok(seen.map((x) => x.model).join() === 'grok-4.7,grok-4.7,grok-4.7,grok-4-fast-non-reasoning', 'switched after 3 failures: ' + seen.map((x) => x.model).join());
ok(seen.at(-1).effort === undefined, 'no reasoning effort for the backup');
const lg = DB.raw.prepare("SELECT v FROM kv WHERE k='log'").get();
ok(lg && lg.v.includes('応答しないため'), 'logged');
// ②1回だけの 503 なら、同じモデルで続ける
seen = []; let n = 0; down = new Set(); const f0 = globalThis.fetch;
globalThis.fetch = async (u, i) => { if (n++ === 0) return new Response('{"error":"busy"}', { status: 503 }); return f0(u, i); };
await X.grokText(env, 'grok-4.7', 'sys', contents, sch, 'x', {});
ok(seen.map((x) => x.model).join() === 'grok-4.7', 'one 503 → same model ' + seen.map((x) => x.model).join());
globalThis.fetch = f0;
// ③429（混雑）は予備に替えない
seen = []; down = new Set(['grok-4.7']); code = 429; let err = '';
try { await X.grokText(env, 'grok-4.7', 'sys', contents, sch, 'x', {}); } catch (e) { err = e.message; }
ok(err.includes('429') && seen.every((x) => x.model === 'grok-4.7') && seen.length === 5, '429 → keep retrying the same model');
// ④予備も落ちている → エラー
seen = []; down = new Set(['grok-4.7', 'grok-4-fast-non-reasoning']); code = 503; err = '';
try { await X.grokText(env, 'grok-4.7', 'sys', contents, sch, 'x', {}); } catch (e) { err = e.message; }
ok(err.includes('503') && seen.length === 5, 'both down → error after 5 tries');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
