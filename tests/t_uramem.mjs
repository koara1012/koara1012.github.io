// 第92版：裏のトーク・グループ・通話で、キャラごとに「表の記憶を使う」（予定・約束以外＋表のトークの最近のやり取り。読むだけ。グループではその子だけが知っている）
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
  ai.push({ sys, sch, user, grok });
  let out;
  if (sch.includes('wait_user')) out = { lines: G.lines, wait_user: false, ...(sch.includes('ramble') ? { ramble: G.ramble } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['次はタコの心臓の話なんだけど', '三つあるんだよ'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('leave_voicemail')) out = { leave_voicemail: false, voicemail: '', send_line: false, line: '' };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"hangup"')) out = { messages: ['……うん、そうなんだ。'], hangup: false, ...(sch.includes('"wake"') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りしながら話した。' };
  else if (sch.includes('group_reply') || sch.includes('"who"')) out = { messages: [{ who: 'アカリ', text: 'うん' }] };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
await call('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await call('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表の設定', uraCharPrompt: '裏の設定', voice: 'akari' } })).char;
const u = (await call('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
const t = (await call('POST', '/char', { char: { name: 'トリビア', prompt: '豆知識が好き', uraOnly: true, voice: 'tri' } })).char;
await call('POST', '/send', { charId: a.id, text: 'こんにちは' }); await call('POST', '/reply', { charId: a.id });


const mem = (kind, text, status = 'open') => DB.raw.prepare("INSERT INTO memories (char_id,kind,text,due,status,created,followed) VALUES (?,?,?,?,?,?,0)").run(a.id, kind, text, kind === 'plan' ? '2026-12-10' : '', status, Date.now());
mem('fact', '毎朝トマトジュースを飲んでいる'); mem('plan', '来週の水曜に歯医者'); mem('promise', '今度カレーを作ってあげる約束'); mem('joke', 'イワシの骨まで食べる人'); mem('user_state', '少し疲れ気味'); mem('recommend', 'あの映画を勧めた');
const memN = () => DB.raw.prepare('SELECT count(*) n FROM memories WHERE char_id=?').get(a.id).n;
const n0 = memN();
const last = (f) => ai.filter(f).at(-1) || {};
const has = (q) => q.sys && q.sys.includes('トマトジュース');
// ①オフ（最初）→ 裏の1対1に入らない
await call('POST', '/send', { charId: a.id + '#ura', text: 'ねえ' }); await call('POST', '/reply', { charId: a.id + '#ura' });
ok(!has(last((x) => x.grok)), 'off: ura talk has no omote memory');
// ②オン
const a2 = (await call('POST', '/char', { char: { ...a, uraUseOmoteMem: true } })).char;
ok(a2.uraUseOmoteMem === true, 'toggle saved');
await call('POST', '/send', { charId: a.id + '#ura', text: 'ねえ' }); await call('POST', '/reply', { charId: a.id + '#ura' });
let q = last((x) => x.grok);
ok(has(q) && q.sys.includes('イワシの骨') && q.sys.includes('少し疲れ気味') && q.sys.includes('あの映画'), 'ura 1:1 talk: facts, joke, state, recommend');
ok(!q.sys.includes('歯医者') && !q.sys.includes('カレーを作って'), 'no plans / promises');
ok(q.sys.includes('同じ人として') && q.sys.includes('表のトークの最近のやり取り') && q.sys.includes('こんにちは'), 'same person + recent omote talk');
ok(q.sys.includes('表の名前は「朱里」'), 'tells the omote name when different');
// ③表には入らない（裏で話したことは同期しない）
ok(memN() === n0, 'omote memories unchanged by ura talk');
// ④裏だけの子は使えない
const u2 = (await call('POST', '/char', { char: { ...u, uraUseOmoteMem: true } })).char;
ok(u2.uraUseOmoteMem === false, 'ura-only char cannot use omote memory');
// ⑤裏のグループ：その子だけが知っている
const g = (await call('POST', '/group', { group: { name: '屋上組', members: [a.id, u.id], synopsis: '屋上' } })).group;
await call('POST', '/send', { charId: g.id + '#ura', text: 'みんな' }); await call('POST', '/reply', { charId: g.id + '#ura' });
q = last((x) => x.grok);
ok(has(q) && q.sys.includes('アカリだけが知っている') && q.sys.includes('ほかの登場人物はこのことを知らない'), 'ura group: only that member knows');
// ⑥裏の1対1の電話（テスト・ふつう）
let r = await call('POST', '/call/start', { charId: a.id, ura: true, test: true });
r = await call('POST', '/call/connect', { id: r.call.id });
ok(has(last((x) => x.sch.includes('"hangup"'))), 'ura test call');
await call('POST', '/call/end', { id: r.call.id });
r = await call('POST', '/call/start', { charId: a.id, ura: true });
r = await call('POST', '/call/connect', { id: r.call.id });
ok(has(last((x) => x.sch.includes('"hangup"'))), 'ura normal call');
await call('POST', '/call/end', { id: r.call.id });
// ⑦裏のグループ通話
r = await call('POST', '/gcall/start', { groupId: g.id, test: true });
r = await call('POST', '/gcall/connect', { id: r.call.id });
q = last((x) => x.sch.includes('wait_user'));
ok(has(q) && q.sys.includes('アカリだけが知っている'), 'ura group call');
await call('POST', '/gcall/end', { id: r.call.id });
ok(memN() === n0, 'still no omote memory added');
// ⑧表のトーク・表の電話は今までどおり（Gemini）
await call('POST', '/send', { charId: a.id, text: 'やあ' }); await call('POST', '/reply', { charId: a.id });
q = last((x) => !x.grok && x.sch.includes('messages'));
ok(!q.sys.includes('表の世界での記憶'), 'omote talk unchanged');
// ⑨オフに戻す
await call('POST', '/char', { char: { ...a2, uraUseOmoteMem: false } });
await call('POST', '/send', { charId: a.id + '#ura', text: 'ねえ' }); await call('POST', '/reply', { charId: a.id + '#ura' });
ok(!has(last((x) => x.grok)), 'off again: gone');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
