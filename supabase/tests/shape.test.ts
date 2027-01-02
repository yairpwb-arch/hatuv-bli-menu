// The shape of an answer (burst / one longer message), with no network.
// npx deno test --no-lock --node-modules-dir=none --no-check --allow-all supabase/tests/shape.test.ts
// deno-lint-ignore-file no-explicit-any
for (const [k, v] of Object.entries({ SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: 's', OPENAI_API_KEY: 'k' })) Deno.env.set(k, v);
let answers: string[] = [], inputs: string[] = [];
globalThis.fetch = (async (i: any, o: any = {}) => {
  if (String(i?.url ?? i).includes('openai.com/v1/responses')) { inputs.push(String(JSON.parse(o.body).input)); const text = answers.shift() ?? ''; return new Response(JSON.stringify({ output: [{ type: 'message', content: [{ type: 'output_text', text }] }], usage: {} })); }
  return new Response('[]');
}) as any;
const { BURST_MAX, lastShape, lintShape, maxPartsFor, nextShape, pickShape } = await import('../functions/whatsapp-webhook/shape.ts');
const { maxParts, runModel, toReply } = await import('../functions/whatsapp-webhook/brain.ts');
const { lintVoice } = await import('../functions/whatsapp-webhook/voiceSkill.ts');
const ok = (c: any, m: string) => { if (!c) throw new Error(m); };
const test = (name: string, fn: () => any) => Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });
const at = (s: number) => new Date(1e12 + s * 1000).toISOString();
const bot = (text: string, s: number) => ({ sender: 'bot', text, created_at: at(s) });
const LONG = 'העוגה בסדר גמור, בשישי הבא תישקל בבוקר לפני אוכל ושתייה וככה השקילה תהיה עקבית יותר ונוכל לראות באמת איך אתה מתקדם משבוע לשבוע';
const FIXED = 'חבל, חשוב שתזכור לפעם הבאה כי אנחנו צריכים את זה כדי למדוד את ההתקדמות שלך';
const db = (value: any, rows: any[] = []) => ({ from: (t: string) => { const q: any = new Proxy({}, { get: (_, k) => k === 'then' ? (r: any) => r({ data: t === 'bot_settings' ? { value } : rows, error: null }) : () => q }); return q; }, rpc: () => Promise.resolve({ data: [] }) }) as any;

test('the last turn: a burst, one message, and what does not count', () => {
  ok(lastShape([bot('ב', 10), bot('א', 0)]) === 'burst', 'burst'); ok(lastShape([bot('א', 0)]) === 'one', 'one');
  ok(lastShape([{ sender: 'client', text: 'x', created_at: at(99) }, bot('ב', 10), bot('א', 0)]) === 'burst', 'after him');
  ok(lastShape([bot('ב', 9000), bot('א', 0)]) === 'one', 'hours apart'); ok(lastShape([]) === null, 'none');
  ok(lastShape([bot(LONG, 10), bot(FIXED, 0)]) === 'one', 'the fixed answer'); ok(lastShape([bot('מעולה', 5), bot('[סימנת 💪🏻 על ההודעה שלו]', 0)]) === 'one', 'a reaction');
});
test('never two bursts in a row, and about half', () => {
  let last: any = null, n = 0; for (let i = 0; i < 20000; i++) { const s = nextShape(last); ok(!(last === 'burst' && s === 'burst'), 'two'); if (s === 'burst') n++; last = s; }
  ok(n / 20000 > 0.4 && n / 20000 < 0.5, `${n / 20000}`);
});
test('the switch: off = nothing, on = every group, or only some', async () => {
  ok(await pickShape(db(undefined), 'a@g.us') === undefined && await pickShape(db({ on: false }), 'a@g.us') === undefined, 'off');
  ok(await pickShape(db({ groups: ['a@g.us'] }), 'b@g.us') === undefined && await pickShape(db({ groups: ['a@g.us'] }), 'a@g.us') !== undefined, 'some');
  ok(await pickShape(db({ on: true }, [bot('ב', 10), bot('א', 0)]), 'a@g.us') === 'one', 'after a burst'); ok(await pickShape(db({ on: true }), '9725@c.us') === undefined, 'private');
});
test('the linter: a long message passes only when it is asked for', () => {
  ok(lintVoice(LONG).length > 0, 'as before'); ok(!lintShape(LONG, 'one').length, lintShape(LONG, 'one').join()); ok(!lintShape(`${FIXED}\n---\n${LONG}`, 'one').length, 'with the fixed answer');
  ok(lintShape(LONG, 'burst').length > 0, 'not in a burst'); ok(lintShape('א\n---\nב', 'one').length === 1, 'split'); ok(lintShape('א\n---\nב\n---\nג\n---\nד', 'burst').length === 1 && !lintShape('א\n---\nב\n---\nג', 'burst').length, 'four');
  ok(lintShape(Array(65).fill('מילה').join(' '), 'one').length === 1, 'too long'); ok(lintShape('כל הכבוד על ההתמדה שלך', 'one').length === 1 && lintShape('מעולה, '.repeat(5), 'one').length === 1, 'banned words, commas');
  ok(!lintShape('מעולה 💪🏻', 'one').length && !lintShape('מעולה 💪🏻', 'burst').length, 'short stays short');
});
test('how many are sent: nothing is lost, and the tags are untouched', () => {
  const five = 'א\n---\nב\n---\nג\n---\nד\n---\nה [העבר]\n[תגובה 💪🏻]';
  const b = toReply(five, maxPartsFor(five, 'burst')), o = toReply(five, maxPartsFor(five, 'one'));
  ok(b.parts.length === BURST_MAX && b.parts.join('').replace(/\s/g, '') === 'אבגדה' && b.handoff && !!b.reaction, 'burst'); ok(o.parts.length === 1 && o.handoff, 'one');
  const f = `${FIXED}\n---\nא\n---\nב`; const r = toReply(f, maxPartsFor(f, 'one')); ok(r.parts[0] === FIXED && r.parts.length === 2, 'fixed'); ok(maxParts('gpt-x', 'a@g.us') === 8, 'without a shape: as before');
});
test('the model is told the shape, and a wrong one is rewritten once', async () => {
  const run = (shape: any, ...a: string[]) => { answers = a; inputs = []; return runModel(db('gpt-test'), { system: 's', user: 'u' }, { chatId: 'a@g.us', model: 'gpt-test', shape }); };
  ok((await run('one', 'א\n---\nב\n---\nג', LONG)).text === LONG && inputs.length === 2 && inputs[0].includes('בהודעה אחת'), 'rewritten'); ok((await run('one', LONG)).text === LONG && inputs.length === 1, 'kept');
  await run(undefined, 'מעולה'); ok(inputs[0] === 'u', 'no shape: the prompt is untouched');
});
