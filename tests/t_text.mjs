// 第103版：教材（Claude がまとめた教材を貼る → 通話・ノベル画面の勉強会。章ごと・確認問題・まとめテスト・進み具合・学習の記録）
import W from './worker.mjs';
import { makeDB } from './fake.mjs';
const DB = makeDB();
const env = { DB, APP_TOKEN: 'pw', GEMINI_API_KEY: 'g', XAI_API_KEY: 'x' };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) };
const flush = async () => { while (waits.length) await waits.shift(); };
const call = async (m, p, b) => { const r = await W.fetch(new Request('https://w' + p, { method: m, headers: { 'X-App-Token': 'pw' }, body: b ? JSON.stringify(b) : undefined }), env, ctx); const d = await r.json(); await flush(); if (!r.ok) throw Object.assign(new Error(p + ' ' + JSON.stringify(d)), { status: r.status }); return d; };
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'ok' : 'FAIL', m); };
const ai = []; const GS = { secret: '', info: '' }; const gx = (sch) => (sch.includes('game_secret') ? { game_secret: GS.secret, game_info: GS.info } : {}); const N = { n: 1 }; const SE = { v: true }; const SN = { v: false }; const G = { lines: [{ speaker: 'アカリ', text: 'ねえ、聞いてる？' }, { speaker: 'ウラ', text: 'うん、聞いてるよ。' }], ramble: [{ speaker: 'トリビア', text: 'ところでカタツムリの歯は一万本以上あるらしくて' }, { speaker: 'トリビア', text: 'しかも生え変わるんだって' }] };
globalThis.fetch = async (u, i) => {
  u = String(u);
  if (!u.includes('googleapis') && !u.includes('x.ai')) return new Response('{}');
  const body = JSON.parse(i.body); const grok = u.includes('x.ai');
  const sys = grok ? body.messages[0].content : body.systemInstruction.parts[0].text, sch = JSON.stringify(grok ? body.response_format : body.generationConfig.responseSchema);
  const user = grok ? body.messages.slice(1).map((x) => typeof x.content === 'string' ? x.content : '').join('\n') : body.contents.map((c) => c.parts.map((p) => p.text || '').join('|')).join('\n');
  const img = JSON.stringify(grok ? body.messages : body.contents).match(/"type":"image_url"|inlineData/g) || [];
  ai.push({ sys, sch, user, grok, imgs: img.length, raw: grok ? JSON.stringify(body.messages) : JSON.stringify(body.contents) });
  let out;
  if (sch.includes('wait_user')) out = { lines: G.lines, wait_user: false, ...gx(sch), ...(sch.includes('story_event') ? { story_event: SE.v } : {}), ...(sch.includes('study_next') ? { study_next: SN.v } : {}), ...(sch.includes('photo_desc') ? { photo_desc: '猫の寝顔' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('ramble') ? { ramble: G.ramble } : {}) };
  else if (sch.includes('"ramble"')) out = { ramble: ['次はタコの心臓の話なんだけど', '三つあるんだよ'] };
  else if (sch.includes('"members"')) out = { members: [] };
  else if (sch.includes('leave_voicemail')) out = { leave_voicemail: false, voicemail: '', send_line: false, line: '' };
  else if (sch.includes('"after"')) out = { answer: true, reason: '', after: 'none', line: '' };
  else if (sch.includes('"unclear"')) out = { chapters: '第1章〜第2章', quiz: [{ q: '光合成で出る気体は？', answer: '二酸化炭素', ok: '不正解' }, { q: '葉緑体の色は？', answer: '緑', ok: '正解' }], unclear: ['光合成の式'], offtext: ['光合成は1日に3回起こると言った'], note: '用語は覚えたが式でつまずいた' };
  else if (sch.includes('"hangup"')) out = { ...(sch.includes('study_next') ? { study_next: SN.v } : {}), messages: Array.from({ length: N.n }, (_, i) => `言葉${i + 1}。`), hangup: false, ...gx(sch), ...(sch.includes('photo_desc') ? { photo_desc: '夕焼けの海' } : {}), ...(sch.includes('ask_photo') ? { ask_photo: false } : {}), ...(sch.includes('"wake"') ? { wake: '' } : {}), ...(sch.includes('reminders') ? { reminders: [] } : {}) };
  else if (sch.includes('"summary"')) out = { summary: '雨宿りしながら話した。' };
  else out = { messages: ['うん'] };
  return new Response(JSON.stringify(grok ? { choices: [{ message: { content: JSON.stringify(out) } }] } : { candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
};
await call('POST', '/settings', { settings: { delayEnabled: false, lifeEnabled: false, quietEnabled: false } });
const a = (await call('POST', '/char', { char: { name: '朱里', uraName: 'アカリ', prompt: '表の設定', uraCharPrompt: '裏の設定', voice: 'akari' } })).char;
const u = (await call('POST', '/char', { char: { name: 'ウラ', prompt: 'p', uraOnly: true, voice: 'ura' } })).char;
await call('POST', '/send', { charId: a.id, text: 'こんにちは' }); await call('POST', '/reply', { charId: a.id });



const B1 = '## 第1章 光合成とは\n- 植物が光で養分をつくる\n- 場所：葉緑体（緑色）\n確認問題：光合成が行われる場所は？（答え：葉緑体）\n## 第2章 材料と生成物\n- 材料：二酸化炭素＋水\n- 生成物：デンプン＋酸素\n確認問題：光合成で出る気体は？（答え：酸素）\n## 第3章 まとめ\n- 光・葉緑体・CO2・水 → デンプン・O2';
// ①教材を貼る・章に分かれる・書き直しても中身が同じなら進み具合はそのまま
let t = (await call('POST', '/text', { text: { title: '光合成', body: B1 } })).text;
ok(t.id.startsWith('tx') && t.chapters.length === 3 && t.chapters[1].title === '第2章 材料と生成物' && t.chapters[1].body.includes('デンプン') && t.prog.ch === 0, 'text saved and split into chapters');
const t2 = (await call('POST', '/text', { text: { title: '見出しなし', body: 'ただのメモ\n二行目' } })).text;
ok(t2.chapters.length === 1 && t2.chapters[0].title === 'はじめに', 'no headings → one chapter');
await call('DELETE', '/text?id=' + t2.id);
ok((await call('GET', '/texts')).texts.length === 1, 'list / delete');
// ②通話の勉強会：今の章だけ送る・study_next で進む
let r = await call('POST', '/call/start', { charId: a.id, study: { subject: '光合成', textId: t.id } });
ok(r.call.study && r.call.study.textId === t.id, 'call has textId');
r = await call('POST', '/call/connect', { id: r.call.id });
const id = r.call.id;
const hang = () => ai.filter((x) => x.sch.includes('"hangup"')).at(-1);
let s = hang().sys;
ok(s.includes('教材：光合成') && s.includes('今の章：第1章「第1章 光合成とは」') && s.includes('場所：葉緑体') && !s.includes('生成物：デンプン') && s.includes('2. 第2章 材料と生成物') && hang().sch.includes('study_next'), 'only current chapter sent (others as titles)');
ok(s.includes('教材に書いていない事実（数字・名前・定義など）は作らない'), 'do-not-invent rule');
SN.v = true; r = await call('POST', '/call/say', { id, text: '葉緑体！' }); SN.v = false;
ok(r.studyProg && r.studyProg.ch === 1 && (await call('GET', '/texts')).texts[0].prog.ch === 1, 'study_next → chapter 2');
await call('POST', '/call/say', { id, text: '次お願い' });
s = hang().sys;
ok(s.includes('今の章：第2章') && s.includes('生成物：デンプン') && s.includes('1. 第1章 光合成とは（終わった）'), 'chapter 2 sent next turn');
// 通話中の［次の章へ］［まとめテストへ］
r = await call('POST', '/call/say', { id, studyGo: 'next' });
ok(r.studyProg.ch === 2 && hang().user.includes('第3章「第3章 まとめ」に進む'), 'manual next chapter');
r = await call('POST', '/call/say', { id, studyGo: 'final' });
s = hang().sys;
ok(s.includes('まとめテスト') && s.includes('4〜5問') && s.includes('場所：葉緑体') && s.includes('生成物：デンプン') && hang().sch.includes('study_next'), 'final test: whole text');
SN.v = true; r = await call('POST', '/call/say', { id, text: '5問中4問！' }); SN.v = false;
ok(r.studyProg.final === true, 'final test done');
await call('POST', '/call/say', { id, text: 'ありがとう' });
ok(hang().sys.includes('復習') && !hang().sch.includes('study_next'), 'review mode after final');
// ③終わったら学習の記録
await call('POST', '/call/end', { id });
let rc = await call('GET', '/text/record?id=' + t.id);
ok(rc.records.length === 1 && rc.records[0].where.includes('電話（朱里）') && rc.records[0].quiz.length === 2, 'record made at call end');
ok(rc.copy.includes('【学習の記録】教材「光合成」') && rc.copy.includes('× 光合成で出る気体は？（答え：二酸化炭素）') && rc.copy.includes('教材にない説明（要確認）：光合成は1日に3回') && rc.copy.includes('復習用の教材'), 'copy text for Claude');
// ④ノベル画面：/meet/say・/reply（裏）・選択肢に教材が入る・記録を残す
await call('POST', '/text/prog', { id: t.id, go: 'reset' });
await call('POST', '/meet/start', { charId: a.id }).catch(() => {});
await call('POST', '/meet/say', { charId: a.id, text: 'よろしく', study: { subject: '光合成', textId: t.id } }).catch((e) => console.log('meet', e.message));
const lastAll = () => ai.at(-1);
ok(ai.some((x) => (x.sys + x.user).includes('今の章：第1章') && (x.sys + x.user).includes('ユーザーが画面のボタンで決める')), 'novel meet: material + button rule');
await call('POST', '/novel/choices', { charId: a.id, world: 'omote', kind: 'study', lines: [{ who: 'char', text: '光合成の場所は？' }], study: { subject: '光合成', textId: t.id, four: true } });
ok(lastAll().sys.includes('場所：葉緑体'), 'choices use material');
let bl = await call('POST', '/text/block', { id: t.id, group: false, four: true }); // 第104版：ふつう・LINE参照のトーク用
ok(bl.block.startsWith('# 今は勉強会（教材：光合成）') && bl.block.includes('今の章：第1章') && bl.block.includes('ユーザーが画面のボタンで決める') && bl.block.includes('4つの選択肢') && bl.text.id === t.id, 'block for local rooms');
try { await call('POST', '/text/block', { id: 'txnope1' }); ok(false, 'missing'); } catch (e) { ok(e.status === 404, 'block 404'); }
r = await call('POST', '/text/prog', { id: t.id, go: 'next' });
ok(r.text.prog.ch === 1, 'novel: next chapter button');
r = await call('POST', '/text/record', { id: t.id, where: 'ノベル画面（朱里）', lines: [{ who: 'char', name: '朱里', text: '問題です' }, { who: 'me', text: '酸素' }] });
ok(r.record && (await call('GET', '/text/record?id=' + t.id)).records.length === 2, 'novel record');
// 書き直し：中身が同じなら進み具合そのまま、変えたら最初から
t = (await call('POST', '/text', { text: { id: t.id, title: '光合成（改）', body: B1 } })).text;
ok(t.prog.ch === 1 && t.title === '光合成（改）', 'rename keeps progress');
t = (await call('POST', '/text', { text: { id: t.id, title: '光合成（改）', body: B1 + '\n## 第4章 おまけ\n- 呼吸' } })).text;
ok(t.prog.ch === 0 && t.chapters.length === 4, 'new content resets progress');
// ふつうの勉強会（教材なし）は今までどおり
r = await call('POST', '/call/start', { charId: a.id, study: { subject: '中学の数学' } });
r = await call('POST', '/call/connect', { id: r.call.id });
ok(hang().sys.includes('内容：中学の数学') && !hang().sch.includes('study_next'), 'plain study unchanged');
await call('POST', '/call/end', { id: r.call.id });
ok((await call('GET', '/text/record?id=' + t.id)).records.length === 2, 'no record for plain study');
// グループ通話でも
const og = (await call('POST', '/ogroup', { group: { name: '理科部', members: [a.id, (await call('POST', '/char', { char: { name: '美羽', prompt: 'p2', voice: 'miu' } })).char.id], lateJoin: true } })).group;
r = await call('POST', '/gcall/start', { groupId: og.id, test: true, study: { subject: '光合成', textId: t.id } });
r = await call('POST', '/gcall/connect', { id: r.call.id });
const gid = r.call.id;
const grp = () => ai.filter((x) => x.sch.includes('wait_user')).at(-1);
ok(grp().sys.includes('今の章：第1章') && grp().sys.includes('先生役になり') && grp().sch.includes('study_next'), 'group call study');
SN.v = true; r = await call('POST', '/gcall/say', { id: gid, text: 'はい' }); SN.v = false;
ok(r.studyProg && r.studyProg.ch === 1, 'group advance');
await call('POST', '/gcall/end', { id: gid });
ok((await call('GET', '/text/record?id=' + t.id)).records.at(-1).where.includes('グループ通話（理科部）'), 'group record');
console.log(fails ? fails + ' FAILED' : 'ALL PASSED');
process.exit(fails ? 1 : 0);
