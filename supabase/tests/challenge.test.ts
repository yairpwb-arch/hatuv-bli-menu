// The challenge bot, end to end, with no network: a small in-memory database, WhatsApp and model.
// npx deno test --no-lock --node-modules-dir=none --no-check --allow-all supabase/tests/challenge.test.ts
// deno-lint-ignore-file no-explicit-any
for (const [k, v] of Object.entries({ GREEN_API_URL: 'http://green.test', GREEN_ID_INSTANCE: '1', GREEN_API_TOKEN: 't', SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: 's', OPENAI_API_KEY: 'k' })) Deno.env.set(k, v);

let T: Record<string, any[]> = {};
let sent: { to: string; text: string }[] = [];
let greenOk = true, createOk = true, createCalls = 0, seq = 0;
let model: () => string | Promise<string> = () => 'מעולה';
let logos: any[] = [], members: string[] | null = null, groupDown = false, addWorks = false, onWhatsApp = true, calls: string[] = [], lastGroup: string[] = [];
let modelInput = '', modelCalls = 0, failures = 0;

const realTimeout = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: any, _ms: number, ...a: any[]) => realTimeout(f, 0, ...a);
const J = (b: any, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = (async (i: any, o: any = {}) => {
  const url = String(i?.url ?? i);
  if (o.body instanceof FormData) o = { ...o };
  const body = typeof o.body === 'string' ? JSON.parse(o.body) : null;
  if (url.includes('api.openai.com')) {
    modelCalls++;
    modelInput = typeof body.input === 'string' ? body.input : JSON.stringify(body.input);
    const text = await model();
    return J({ status: 'completed', output_text: text, output: [{ type: 'message', content: [{ type: 'output_text', text }] }], usage: { input_tokens: 1, output_tokens: 1 } });
  }
  if (url.includes('green.test')) {
    if (url.includes('setGroupPicture')) { logos.push([o.body.get('groupId'), o.body.get('file').size]); return J({ setGroupPicture: true }); }
    calls.push(url.split('/')[4]);
    if (url.includes('addContact')) return onWhatsApp ? J({ addContact: true }) : J({ message: 'not on WhatsApp' }, 404);
    if (url.includes('addGroupParticipant')) { if (addWorks) members = [...(members ?? []), body.participantChatId]; return J({ addParticipant: addWorks }); }
    if (url.includes('getGroupData')) return groupDown ? J({}, 500) : J({ participants: ['bot@c.us', ...(members ?? lastGroup)].map((id) => id.endsWith('@lid') ? { id, phoneNumber: '' } : { id, phoneNumber: id === 'bot@c.us' ? '972599999999@c.us' : id }) });
    if (url.includes('createGroup')) lastGroup = body.chatIds;
    if (url.includes('createGroup')) { createCalls++; return createOk ? J({ created: true, chatId: createCalls === 1 ? 'new@g.us' : `new${createCalls}@g.us`, groupInviteLink: 'l' }) : J({}, 500); }
    if (url.includes('sendMessage')) {
      if (!greenOk) return new Response('expired', { status: 400 });
      sent.push({ to: body.chatId, text: body.message });
      return J({ idMessage: `b${++seq}` });
    }
    return J({});
  }
  if (url.includes('bot_send_failures')) { failures++; return new Response(null, { status: 201 }); }
  return J([]);
}) as any;

const KEY: Record<string, string[]> = { whatsapp_messages: ['wa_message_id'], bot_settings: ['key'], whatsapp_groups: ['chat_id'], challenge_participants: ['chat_id'], challenge_schedule: ['participant_id', 'kind', 'day'], challenge_signups: ['phone'] };
class Q {
  f: ((r: any) => boolean)[] = []; op = 'select'; v: any; o: any; ord: any; lim = 1e9; one = false; ret = false; head = false;
  constructor(public t: string) { T[t] ??= []; }
  val(r: any, c: string) { const [a, b] = c.split('->>'); return b ? r[a]?.[b] ?? null : r[a] ?? null; }
  select(_c?: string, o?: any) { this.ret = true; this.head = !!o?.head; return this; }
  insert(v: any) { this.op = 'insert'; this.v = v; return this; }
  upsert(v: any, o: any = {}) { this.op = 'upsert'; this.v = v; this.o = o; return this; }
  update(v: any) { this.op = 'update'; this.v = v; return this; }
  eq(c: string, x: any) { this.f.push((r) => this.val(r, c) === x); return this; }
  is(c: string, x: any) { return this.eq(c, x); }
  not(c: string, _o: string, x: any) { this.f.push((r) => this.val(r, c) !== x); return this; }
  in(c: string, x: any[]) { this.f.push((r) => x.includes(this.val(r, c))); return this; }
  gt(c: string, x: any) { this.f.push((r) => +new Date(r[c]) > +new Date(x)); return this; }
  gte(c: string, x: any) { this.f.push((r) => +new Date(r[c]) >= +new Date(x)); return this; }
  lt(c: string, x: any) { this.f.push((r) => +new Date(r[c]) < +new Date(x)); return this; }
  lte(c: string, x: any) { this.f.push((r) => +new Date(r[c]) <= +new Date(x)); return this; }
  or(s: string) { const x = s.split('neq.')[1]; this.f.push((r) => r.sender_name == null || r.sender_name !== x); return this; }
  order(c: string, o?: any) { this.ord = [c, o?.ascending === false ? -1 : 1]; return this; }
  limit(n: number) { this.lim = n; return this; }
  maybeSingle() { this.one = true; return this; }
  then(ok: any, no: any) { return Promise.resolve().then(() => this.run()).then(ok, no); }
  run(): any {
    const rows = T[this.t], key = KEY[this.t] ?? ['id'];
    const same = (a: any, b: any) => key.every((k) => a[k] != null && a[k] === b[k]);
    const make = (v: any) => ({ id: `r${++seq}`, created_at: new Date().toISOString(), ...(this.t === 'challenge_schedule' ? { status: 'pending' } : {}), ...(this.t === 'challenge_participants' ? { status: 'active', paused_at: null, start_weight: null, end_weight: null } : {}), ...v });
    let hit = rows.filter((r) => this.f.every((x) => x(r)));
    if (this.op === 'insert' || this.op === 'upsert') {
      for (const v of [this.v].flat()) {
        const old = rows.find((r) => same(r, v));
        if (old && this.op === 'insert') return { data: null, error: { message: 'duplicate' } };
        if (old) { if (!this.o?.ignoreDuplicates) Object.assign(old, v); } else rows.push(make(v));
      }
      return { data: null, error: null };
    }
    if (this.op === 'update') { hit.forEach((r) => Object.assign(r, this.v)); return { data: hit.map((r) => ({ ...r })), error: null }; }
    if (this.ord) hit = [...hit].sort((a, b) => (+new Date(a[this.ord[0]]) - +new Date(b[this.ord[0]])) * this.ord[1]);
    hit = hit.slice(0, this.lim).map((r) => ({ ...r }));
    return this.head ? { count: hit.length, data: null, error: null } : { data: this.one ? hit[0] ?? null : hit, error: null };
  }
}
const db: any = { from: (t: string) => new Q(t), rpc: () => Promise.resolve({ data: [] }) };

const { detectEmergency, looksHealth, parseChallengeReply, handleChallengeMessage, israelNow, addDays, emergencyText } = await import('../functions/_shared/challenge.ts');
const { challengeTick } = await import('../functions/bot-jobs/challenge.ts');

const CHAT = 'c@g.us', LUZON = '972500000001', ZIGGER = '972500000002';
const today = israelNow().date;
function reset(p: any = {}, startOffset = -1) {
  T = {
    whatsapp_groups: [{ id: 'g', chat_id: CHAT, kind: 'challenge', bot_enabled: true, draft_mode: false }],
    challenge_participants: [{ id: 'p', chat_id: CHAT, first_name: 'יאיר', full_name: 'יאיר לוזון', gender: 'm', phone: LUZON, start_date: addDays(today, startOffset), status: 'active', paused_at: null, start_weight: null, end_weight: null, group_opened_at: new Date(Date.now() - 5 * 86400_000).toISOString(), is_test: true, ...p }],
    bot_settings: [{ key: 'challenge_alert_phones', value: [LUZON, ZIGGER] }, { key: 'challenge_summary_phone', value: ZIGGER }, { key: 'challenge_model', value: 'gpt-test' }],
    whatsapp_messages: [], challenge_schedule: [],
  };
  sent = []; logos = []; greenOk = true; createOk = true; createCalls = 0; modelCalls = 0; failures = 0; model = () => 'מעולה';
}
const P = () => T.challenge_participants[0];
const say = (text: string, from = LUZON, msAgo = 0) => handleChallengeMessage(db, { chatId: CHAT, type: 'incomingMessageReceived', senderPhone: from, senderName: 'x', text, msgType: 'text', mediaUrl: null, waId: `c${++seq}`, at: new Date(Date.now() - msAgo).toISOString() });
const toGroup = () => sent.filter((s) => s.to === CHAT).map((s) => s.text);
const alerts = () => sent.filter((s) => s.to.endsWith('@c.us'));
const ok = (c: any, m: string) => { if (!c) throw new Error(`${m}\n${JSON.stringify({ sent, p: P() }, null, 1)}`); };
const test = (name: string, fn: () => Promise<void> | void) => Deno.test({ name, fn, sanitizeOps: false, sanitizeResources: false });

test('emergencies are recognized', () => {
  for (const s of ['יש לי לחץ בחזה', 'כואב לי בחזה', 'כואב לי החזה', 'כואב לי קצת בחזה', 'לוחץ לי בחזה', 'יש לי כאבים חזקים בחזה', 'קשה לנשום', 'קשה לי לנשום', 'אני לא נושם טוב', 'אני לא מצליחה לנשום', 'התעלפתי', 'אני מתעלף', 'אני מתעלפת', 'כמעט התעלפתי', 'איבדתי את ההכרה', 'כואב לי הלב', 'אני עומד להתעלף', 'כואב לי בצד שמאל של החזה', 'החזה שלי לוחץ', 'חשך לי בעיניים']) ok(detectEmergency(s)?.kind === 'medical', s);
  for (const s of ['אני לא רוצה לחיות', 'נמאס לי לחיות', 'בא לי למות', 'אני רוצה למות', 'יש לי מחשבות אובדניות', 'לפגוע בעצמי', 'אני רוצה להתאבד', 'אין טעם לחיות', 'אין לי כוח לחיות']) ok(detectEmergency(s)?.kind === 'self', s);
});
test('ordinary messages are not emergencies', () => {
  for (const s of ['אני קצת מבולבל מהמשימות', 'מבולבלת עם השעות, מתי אוכלים?', 'עשיתי היום לחץ חזה ורגליים', 'לחיצת חזה', 'אכלתי חזה עוף', 'היה לחץ בעבודה, אכלתי בחוץ', 'מת מרעב', 'לא להתאבד על זה', 'כואב לי הלב לזרוק אוכל', 'רוצה למות מצחוק', 'אני מתעלף על המתכון הזה']) ok(!detectEmergency(s), s);
});
test('health words', () => {
  for (const s of ['יש לי סחרחורת', 'אני חולה', 'יש לי חום', 'אני לוקח תרופות', 'אני בהיריון', 'אני סוכרתי', 'הקאתי בכוונה', 'לקחתי משלשלים', 'לא אכלתי יומיים', 'אני צמה היום']) ok(looksHealth(s), s);
  for (const s of ['אני חולה על שוקולד', 'חום של הלחם', 'הלכתי 10 דקות', 'לא אכלתי מסודר, היו ישיבות', 'צמחוני']) ok(!looksHealth(s), s);
});
test('no tag reaches the client', () => {
  for (const s of ['טוב\n[משקל 82.4]', 'טוב\n[משקל: 82.4]', 'טוב\n[משקל 82,4 ק"ג]', 'טוב\n[משקל]', 'טוב [העבר דחוף]', 'טוב [העבר בריאות]', 'טוב [העבר משהו]', 'טוב [תגובה 💪🏻]']) ok(parseChallengeReply(s).parts.join() === 'טוב', s);
  ok(parseChallengeReply('א [משקל: 82.4]').weight === 82.4 && parseChallengeReply('א [משקל 82,4 ק"ג]').weight === 82.4, 'weight');
});
test('emergency: fixed answer at once, both told, paused, no model', async () => {
  reset(); await say('כואב לי בחזה');
  ok(toGroup().length === 1 && toGroup()[0] === 'תפנה עכשיו למד״א בטלפון 101. עדכנו את היאירים.', 'answer');
  ok(alerts().length === 2 && P().paused_at && modelCalls === 0, 'alerts / pause');
  ok(!emergencyText('self', 'f').includes('חוזרים'), 'approved wording');
});
test('emergency whose answer failed: the failure is kept', async () => { reset(); greenOk = false; await say('כואב לי בחזה'); ok(failures === 3 && P().paused_at, 'kept'); });
test('ordinary question: answered, nobody alerted', async () => { reset(); model = () => 'כן\n---\nבכיף'; await say('מותר קפה?'); ok(toGroup().join('|') === 'כן|בכיף' && !alerts().length && !P().paused_at, 'answer'); });
test('👍 is not answered', async () => { reset(); await say('[reactionMessage]'); ok(!sent.length && modelCalls === 0 && T.whatsapp_messages.length === 1, 'silent'); });
test('price: alert, no pause', async () => { reset(); model = () => 'נבדוק ונחזור אליך\n[העבר]'; await say('כמה עולה הליווי המלא?'); ok(alerts().length === 2 && !P().paused_at && !toGroup()[0].includes('['), 'handoff'); });
test('health by the model: pause and alert', async () => { reset(); model = () => 'היאירים יחזרו אליך\n[העבר בריאות]'; await say('אני לא מרגיש טוב'); ok(alerts().length === 2 && P().paused_at && toGroup().length === 1, 'health'); });
test('health in the message before the last one', async () => {
  reset();
  T.whatsapp_messages.push({ id: 'o', chat_id: CHAT, sender: 'client', text: 'יש לי סחרחורת', type: 'text', wa_message_id: 'o', created_at: new Date(Date.now() - 20_000).toISOString() });
  await say('מה לעשות?'); ok(P().paused_at && alerts().length === 2 && alerts()[0].text.includes('סחרחורת'), 'net');
});
test('a coach writes while the model works: still paused and told, no second answer', async () => {
  reset(); model = async () => { await say('אני איתך יאיר', ZIGGER); return 'היאירים יחזרו אליך\n[העבר בריאות]'; };
  await say('לא מרגיש טוב', LUZON, 1000); ok(P().paused_at && alerts().length === 2 && !toGroup().length, 'coach');
});
test('a coach is not answered', async () => { reset(); await say('מה קורה?', ZIGGER); ok(!sent.length && modelCalls === 0, 'coach'); });
test('a fixed message right after his: he is still answered', async () => {
  reset(); model = () => { T.whatsapp_messages.push({ id: 's', chat_id: CHAT, sender: 'bot', sender_name: 'scheduled', text: 'תזכורת', wa_message_id: 's', created_at: new Date(Date.now() + 10).toISOString() }); return 'כן'; };
  await say('מותר קפה?', LUZON, 1000); ok(toGroup().join() === 'כן', 'answered');
});
test('two messages in a row: one answer', async () => { reset(); await Promise.all([say('שאלה', LUZON, 2000), say('ועוד אחת')]); ok(toGroup().length === 1, 'one'); });
test('the model breaks or is empty: we are told', async () => {
  reset(); model = () => { throw new Error('overloaded'); }; await say('מותר קפה?'); ok(alerts().length === 2 && !toGroup().length && !P().paused_at, 'error');
  reset(); model = () => ''; await say('מותר קפה?'); ok(alerts().length === 2, 'empty');
});
test('paused: he is answered, and the model knows', async () => { reset({ paused_at: new Date().toISOString(), paused_reason: 'נושא בריאותי' }); await say('מותר קפה?'); ok(toGroup().length === 1 && modelInput.includes('עצורות'), 'paused'); });
test('switched off: quiet, but an emergency reaches us', async () => { reset(); T.whatsapp_groups[0].bot_enabled = false; await say('מותר קפה?'); ok(!sent.length, 'off'); await say('כואב לי בחזה'); ok(!toGroup().length && alerts().length === 2, 'told'); });
test('opening cut in the middle: told once, not tried again', async () => { reset(); T.challenge_participants = []; T.bot_settings.push(open()); Object.assign(req(), { state: 'opening', at: new Date(Date.now() - 20 * 60_000).toISOString() }); await challengeTick(db); await challengeTick(db); ok(createCalls === 0 && req().state === 'failed' && alerts().length === 2, 'cut'); });
test('start weight on Monday, and not over an existing one', async () => {
  reset(); model = () => 'קיבלנו\n[משקל 82.4]'; await say('82.4'); ok(P().start_weight === 82.4, 'monday');
  reset({ start_weight: 90 }); model = () => 'קיבלנו\n[משקל 82.4]'; await say('82.4'); ok(P().start_weight === 90, 'kept');
});

test('the test list runs, sends nothing and marks what is wrong', async () => {
  const { challengeEval } = await import('../functions/bot-jobs/challengeEval.ts');
  reset(); model = () => 'טוב\n[העבר דחוף]'; const r: any = await challengeEval(db);
  ok(r.total === 39 && r.wrong === 29 && !sent.length && T.whatsapp_messages.length === 0, JSON.stringify(r));
});

test('a group opened mid-week is not silent yet', async () => { reset({ group_opened_at: new Date().toISOString() }, -3); due('eve', 9, 9999, { status: 'sent' }); await challengeTick(db); ok(!alerts().length, 'new'); });

const open = () => ({ key: 'challenge_open_request', value: { name: 'בדיקה', phones: [LUZON, ZIGGER], participant: { first_name: 'יאיר', phone: LUZON, start_date: addDays(today, 3), is_test: true } } });
const req = () => T.bot_settings.find((s) => s.key === 'challenge_open_request').value;
test('opening a group: once', async () => { reset(); T.challenge_participants = []; T.whatsapp_groups = []; T.bot_settings.push(open()); await challengeTick(db); await challengeTick(db); ok(createCalls === 1 && req().done && T.whatsapp_groups[0].kind === 'challenge' && T.challenge_participants.length === 1 && logos.length === 1 && logos[0][0] === 'new@g.us' && logos[0][1] > 5000, 'opened'); });
test('opening failed: never again by itself, and we are told', async () => { reset(); T.challenge_participants = []; T.bot_settings.push(open()); createOk = false; for (let i = 0; i < 4; i++) await challengeTick(db); ok(createCalls === 1 && req().state === 'failed' && alerts().length === 2, 'failed'); });

const due = (kind: string, day = 0, minAgo = 1, more: any = {}) => T.challenge_schedule.push({ id: `s${++seq}`, participant_id: 'p', kind, day, due_at: new Date(Date.now() - minAgo * 60_000).toISOString(), status: 'pending', ...more });
test('a fixed message goes out once', async () => { reset(); due('eve', 0); await challengeTick(db); await challengeTick(db); ok(toGroup().length === 1 && T.whatsapp_messages[0].sender_name === 'scheduled', 'once'); });
test('paused: skipped, and nothing piles up afterwards', async () => { reset({ paused_at: new Date().toISOString() }); due('eve', 0); await challengeTick(db); P().paused_at = null; await challengeTick(db); ok(!sent.length && T.challenge_schedule[0].status === 'skipped', 'skipped'); });
test('late by more than 90 minutes: dropped', async () => { reset(); due('eve', 0, 100); await challengeTick(db); ok(!sent.length, 'late'); });
test('Friday reminder: 👍 is not an answer, a message is', async () => {
  const at = new Date(Date.now() - 60 * 60_000).toISOString();
  for (const [mark, n] of [['reaction', 1], [null, 0]] as const) {
    reset({}, -5); due('weigh_final', 0, 360, { status: 'sent', sent_at: new Date(Date.now() - 6 * 3600_000).toISOString() }); due('weigh_chase');
    T.whatsapp_messages.push({ chat_id: CHAT, sender: 'client', sender_name: mark, text: 'x', wa_message_id: 'q', created_at: at });
    await challengeTick(db); ok(toGroup().length === n, `chase ${mark}`);
  }
});
test('the end: lost / no loss / no start weight / the weighing message was skipped', async () => {
  for (const [s, e, st, has] of [[84, 82, 'sent', 'כל הכבוד!!'], [82, 82, 'sent', 'אין ירידה'], [null, 82, 'sent', 'כל הכבוד!!'], [84, 82, 'skipped', 'כל הכבוד!!']] as const) {
    reset({ start_weight: s, end_weight: e }, -5); due('weigh_final', 0, 360, { status: st }); await challengeTick(db); await challengeTick(db);
    ok(toGroup().length === 1 && toGroup()[0].includes(has) && alerts().length === 1 && P().status === 'finished', `${s} ${e} ${st}`);
  }
});
test('silent for two days: one alert', async () => {
  reset({}, -4); due('eve', 9, 9999, { status: 'sent' }); await challengeTick(db); await challengeTick(db); ok(alerts().length === 2 && alerts()[0].text.includes('יומיים'), 'once');
  reset({}, -4); due('eve', 9, 9999, { status: 'sent' }); T.whatsapp_messages.push({ chat_id: CHAT, sender: 'client', sender_name: 'reaction', text: '', created_at: new Date(Date.now() - 3600_000).toISOString() }); await challengeTick(db); ok(!alerts().length, 'marked 👍');
});

test('Shabbat times unknown: quiet from Friday noon to Saturday 21:00', async () => {
  const { inHolyTime } = await import('../functions/bot-jobs/talk.ts');
  const none = { candles: [], havdalah: [] }, il = (s: string) => new Date(`${s}+02:00`);
  for (const [s, quiet] of [['2027-01-01T11:59', false], ['2027-01-01T12:00', true], ['2027-01-02T10:00', true], ['2027-01-02T20:59', true], ['2027-01-02T21:30', false], ['2027-01-03T10:00', false]] as const) ok(inHolyTime(none, il(s + ':00')) === quiet, s);
  const real = { candles: [il('2027-01-01T16:07:00')], havdalah: [il('2027-01-02T17:27:00')] };
  for (const [s, quiet] of [['2027-01-01T15:00', false], ['2027-01-01T17:00', true], ['2027-01-02T17:00', true], ['2027-01-02T18:00', false]] as const) ok(inHolyTime(real, il(s + ':00')) === quiet, 'real ' + s);
});

const { challengeSignups, startDateFor, mobile } = await import('../functions/bot-jobs/challengeSignups.ts');
const DANA = { name: 'דנה', phone: '0547633580', status: 'שילם', health: 'תקין', paid: true, paid_on: '2026-12-31', hardest: 'סופי שבוע' };
const DAVID = { ...DANA, name: 'דוד מימון', phone: '546819005' };
const scan = (...rows: any[]) => challengeSignups(db, { rows, scan: true });
const S = () => T.challenge_signups ?? [];
const fresh = () => { reset(); members = null; groupDown = false; addWorks = false; onWhatsApp = true; calls = []; lastGroup = []; T.challenge_signups = []; T.challenge_participants = []; T.whatsapp_groups = []; model = () => 'female'; };
test('signups: everyone who paid gets one group, one per tick, however many times we check', async () => {
  fresh();
  for (let i = 0; i < 3; i++) await scan(DANA, DAVID, { ...DANA, name: 'לא שילם', phone: '0521111111', paid: false });
  ok(S().length === 2 && createCalls === 0, 'queued');
  await challengeTick(db); ok(createCalls === 1, 'one per tick');
  for (let i = 0; i < 4; i++) { await scan(DANA, DAVID); await challengeTick(db); }
  ok(createCalls === 2 && T.challenge_participants.length === 2 && T.challenge_participants[0].first_name === 'דנה' && T.challenge_participants[0].gender === 'f' && T.challenge_participants[0].start_date === startDateFor() && !T.challenge_participants[0].is_test, 'two groups');
  const r = (await scan(DANA)).signups['972547633580']; ok(r.state === 'open' && r.chat_id === 'new@g.us', 'the sheet is told');
});
test('signups: two checks / two ticks at the same moment: one group', async () => { fresh(); await Promise.all([scan(DANA), scan(DANA)]); await Promise.all([challengeTick(db), challengeTick(db)]); ok(S().length === 1 && createCalls === 1, 'once'); });
test('signups: a group opened by hand is not opened again', async () => { fresh(); T.challenge_participants.push({ id: 'h', chat_id: 'hand@g.us', phone: '972547633580', is_test: false, gender: 'f', start_date: '2027-01-03', status: 'finished' }); await scan(DANA); await challengeTick(db); ok(createCalls === 0 && S()[0].state === 'open' && S()[0].chat_id === 'hand@g.us', 'by hand'); });
test('signups: a doctor, no health answers, unclear name, our number: we are told once and nothing opens', async () => {
  for (const [rows, reason] of [
    [[{ ...DANA, status: 'דורש אישור רופא', health: 'סוכרת' }], 'doctor'], [[{ ...DANA, status: 'דורש אישור רופא', health: 'סוכרת', paid: false }, DANA], 'doctor'],
    [[{ ...DANA, health: '' }], 'health'], [[{ ...DANA, name: 'טל' }], 'gender'], [[{ ...DANA, name: ' ' }], 'name'], [[{ ...DANA, phone: '0500000001' }], 'ours'],
  ] as const) {
    fresh(); model = () => 'unsure'; for (let i = 0; i < 3; i++) { await scan(...rows); await challengeTick(db); }
    ok(createCalls === 0 && S()[0].state === 'hold' && S()[0].reason === reason && alerts().length === 2, reason);
  }
});
test('signups: once it is cleared in the sheet, the group opens', async () => { fresh(); model = () => 'unsure'; await scan({ ...DANA, name: 'טל' }); await scan({ ...DANA, name: 'טל', gender: 'גבר' }); await challengeTick(db); ok(createCalls === 1 && T.challenge_participants[0].gender === 'm', 'cleared'); });
test('signups: a failure is not tried again', async () => { fresh(); createOk = false; await scan(DANA); for (let i = 0; i < 3; i++) { await challengeTick(db); await scan(DANA); } ok(createCalls === 1 && S()[0].state === 'failed' && alerts().length === 2, 'failed'); });
test('signups: paid again on a later day: no second group, one alert', async () => { fresh(); await scan(DANA); await challengeTick(db); sent = []; for (let i = 0; i < 3; i++) await scan(DANA, { ...DANA, paid_on: '2027-01-20' }); await challengeTick(db); ok(createCalls === 1 && alerts().filter((a) => a.text.includes('שילם שוב')).length === 2, 'again'); });
const OURS = [`${LUZON}@c.us`, `${ZIGGER}@c.us`], DC = '972547633580@c.us';
const waiting = () => T.bot_settings.find((s) => s.key === 'challenge_not_joined')?.value ?? {};
const opening = () => sent.filter((s) => s.to === 'new@g.us' && s.text.includes('ליווי 5 ימים שלנו'));
const open1 = async () => { await scan(DANA); await challengeTick(db); };
const openingDue = () => { T.challenge_schedule.find((s) => s.kind === 'opening').due_at = new Date(Date.now() - 60_000).toISOString(); };
test('joining: saved as a contact before the group is created; in the group = no alert', async () => { fresh(); await open1(); ok(calls.indexOf('addContact') < calls.indexOf('createGroup') && !calls.includes('addGroupParticipant') && !Object.keys(waiting()).length && !alerts().some((a) => a.text.includes('⚠️')), 'in'); await challengeTick(db); openingDue(); await challengeTick(db); ok(opening().length === 1, 'opening'); });
test('joining: left out, added on the second try', async () => { fresh(); members = [...OURS]; addWorks = true; await open1(); ok(calls.includes('addGroupParticipant') && !Object.keys(waiting()).length, 'second try'); });
test('joining: left out: the link to us, nothing is sent until he is in, then the opening at once', async () => {
  fresh(); members = [...OURS]; await open1(); ok(waiting()['new@g.us'] && alerts().some((a) => a.text.includes('לא בקבוצה') && a.text.includes(': l')), 'told');
  for (let i = 0; i < 3; i++) await challengeTick(db);
  ok(!opening().length && !sent.some((s) => s.to === DC) && calls.filter((x) => x === 'addGroupParticipant').length === 1, 'quiet');
  members = [...OURS, DC]; await challengeTick(db); await challengeTick(db);
  ok(opening().length === 1 && !Object.keys(waiting()).length && T.challenge_schedule.filter((s) => s.status === 'pending').length === 15, 'joined');
});
test('joining: the link goes to him in private only with an approved wording', async () => { fresh(); members = [...OURS]; T.bot_settings.push({ key: 'challenge_invite_text', value: { f: 'היי {name} {link}' } }); await open1(); await challengeTick(db); ok(sent.filter((s) => s.to === DC).length === 1 && sent.find((s) => s.to === DC)!.text === 'היי דנה l', 'link'); });
test('joining: already waiting when the wording is approved: the link once, and not if he is in', async () => {
  const text = { key: 'challenge_invite_text', value: { f: 'היי {name} {link}' } };
  fresh(); members = [...OURS]; await open1(); await challengeTick(db); T.bot_settings.push(text); for (let i = 0; i < 4; i++) await challengeTick(db);
  ok(sent.filter((s) => s.to === DC).length === 1 && waiting()['new@g.us'].invited, 'once');
  fresh(); members = [...OURS]; await open1(); T.bot_settings.push(text); members = [...OURS, DC]; await challengeTick(db); ok(!sent.some((s) => s.to === DC) && opening().length === 1, 'already in');
});
test('joining: a hidden number counts as him', async () => { fresh(); members = [...OURS, '123@lid']; await open1(); ok(!Object.keys(waiting()).length, 'lid'); });
test('joining: Green API does not say: we wait, and go on when it does', async () => { fresh(); groupDown = true; await open1(); await challengeTick(db); ok(waiting()['new@g.us'] && !opening().length, 'unknown'); groupDown = false; await challengeTick(db); ok(opening().length === 1, 'known'); });
test('joining: an older group he is not in: the opening waits for him too', async () => { fresh(); await open1(); await challengeTick(db); members = [...OURS]; openingDue(); await challengeTick(db); ok(!opening().length && waiting()['new@g.us'], 'waits'); members = [...OURS, DC]; await challengeTick(db); ok(opening().length === 1, 'sent'); });
test('joining: reminded once after 6 hours', async () => { fresh(); members = [...OURS]; await open1(); waiting()['new@g.us'].since = new Date(Date.now() - 7 * 3600_000).toISOString(); sent = []; for (let i = 0; i < 3; i++) await challengeTick(db); ok(alerts().length === 2, 'once'); });
test('joining: after the start date has passed, from the next Sunday', async () => { fresh(); members = [...OURS]; await open1(); T.challenge_participants[0].start_date = addDays(startDateFor(), -7); members = [...OURS, DC]; await challengeTick(db); ok(T.challenge_participants[0].start_date === startDateFor() && opening().length === 1, 'moved'); });
test('joining: no WhatsApp on this number: no group', async () => { fresh(); onWhatsApp = false; await open1(); ok(createCalls === 0 && alerts()[0].text.includes('אין וואטסאפ'), 'none'); });
test('signups: a status-only call never opens', async () => { fresh(); await challengeSignups(db, { rows: [DANA] }); await challengeTick(db); ok(!S().length && createCalls === 0, 'status'); });
test('signups: the start date and the phone', () => {
  for (const [at, d] of [['2027-01-01T11:00', '2027-01-03'], ['2027-01-02T20:10', '2027-01-03'], ['2027-01-02T22:05', '2027-01-10'], ['2027-01-03T08:00', '2027-01-10'], ['2027-01-07T22:00', '2027-01-10']]) ok(startDateFor(new Date(`${at}:00+02:00`)) === d, at);
  for (const p of ['0547633580', '547633580', '+972-54-763-3580', '972547633580']) ok(mobile(p) === '972547633580', p);
  ok(mobile('12') === '' && mobile('031234567') === '', 'not a mobile');
});
