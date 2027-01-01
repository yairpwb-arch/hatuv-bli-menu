// The challenge's fixed messages, for bot-jobs ({ job: 'challenge' }, every 5 minutes by pg_cron).
// Each message is a row in challenge_schedule, CLAIMED (pending → sending) before it is sent, so a
// second run can never send it twice; the pause is checked again right before every send; a message
// that is more than 90 minutes late is dropped (after a pause nothing that piled up is sent).

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { setting } from '../_shared/botkit.ts';
import { LOGO_JPG } from '../_shared/challengeLogo.ts';
import { digits } from '../_shared/wa.ts';
import {
  addDays, alertPartners, atIsrael, greenUrl, israelNow, sendAndKeep, sendChallengeText,
} from '../_shared/challenge.ts';
import {
  DAY1_TASKS, FINISH_LOST, FINISH_NO_WEIGHT, WEIGH_CHASE, eveningMessage, finishNoLoss, finishSummary,
  noonReminder, opening, weighFinalMorning, weighFirstEve, weighFirstMorning,
} from '../_shared/challengeMessages.ts';
import type { Gender } from '../_shared/challengeMessages.ts';
import { openNextSignup } from './challengeSignups.ts';

type Row = Record<string, any>;
const MIN = 60_000;
/** A message later than this after its time is dropped. */
const STALE_MS = 90 * MIN;

// ── The schedule of one participant ──────────────────────────────────────────

/** Creates every message of the 5 days (once; the unique key makes a second call harmless). */
async function ensureSchedule(db: SupabaseClient, p: Row) {
  const { count } = await db.from('challenge_schedule').select('id', { count: 'exact', head: true }).eq('participant_id', p.id);
  if ((count ?? 0) > 0) return;
  const S: string = p.start_date; // the first Sunday
  const openAt = new Date(new Date(p.group_opened_at).getTime() + 60 * MIN);
  const row = (kind: string, day: number, due: Date) => ({ participant_id: p.id, kind, day, due_at: due.toISOString() });
  const rows = [
    row('opening', 0, openAt),
    // Saturday 20:00, but never before the opening message.
    row('day1_tasks', 0, new Date(Math.max(atIsrael(addDays(S, -1), '20:00').getTime(), openAt.getTime() + 2 * MIN))),
    row('weigh_first', 0, atIsrael(S, '06:00')),
  ];
  for (let d = 0; d < 5; d++) {
    rows.push(row('noon', d, atIsrael(addDays(S, d), '12:00')));
    rows.push(row('eve', d, atIsrael(addDays(S, d), '20:00')));
  }
  const fri = addDays(S, 5);
  rows.push(row('weigh_final', 0, atIsrael(fri, '06:00')), row('weigh_chase', 0, atIsrael(fri, '12:00')), row('finish_check', 0, atIsrael(fri, '15:00')));
  const { error } = await db.from('challenge_schedule').upsert(rows, { onConflict: 'participant_id,kind,day', ignoreDuplicates: true });
  if (error) console.error('[challenge] schedule failed', error.message);
}

async function sentId(db: SupabaseClient, participantId: string, kind: string, day: number): Promise<string | null> {
  const { data } = await db.from('challenge_schedule').select('wa_message_id').eq('participant_id', participantId).eq('kind', kind).eq('day', day).eq('status', 'sent').maybeSingle();
  return (data?.wa_message_id as string | undefined) ?? null;
}

/** Did the client write anything after this moment? (An emoji on our message isn't an answer.) */
async function clientWroteAfter(db: SupabaseClient, chatId: string, since: string): Promise<boolean> {
  const { data } = await db.from('whatsapp_messages').select('id').eq('chat_id', chatId).eq('sender', 'client')
    .or('sender_name.is.null,sender_name.neq.reaction').gt('created_at', since).limit(1);
  return (data ?? []).length > 0;
}

// ── Sending one scheduled message ─────────────────────────────────────────────

/** Returns [the id of the first message sent, a note]; id null = failed. */
async function sendOne(db: SupabaseClient, p: Row, s: Row): Promise<{ id: string | null; note?: string; skip?: string }> {
  const chat = p.chat_id as string;
  const gender = (p.gender === 'f' ? 'f' : 'm') as Gender;
  const now = new Date();
  switch (s.kind) {
    case 'opening': {
      const friday = israelNow(now).weekday === 5;
      return { id: await sendAndKeep(db, chat, opening(gender, p.first_name, friday), null, true) };
    }
    case 'day1_tasks': {
      const id = await sendAndKeep(db, chat, DAY1_TASKS, null, true);
      if (id) await sendAndKeep(db, chat, weighFirstEve(gender), null, true);
      return { id };
    }
    case 'weigh_first':
      return { id: await sendAndKeep(db, chat, weighFirstMorning(gender), null, true) };
    case 'eve':
      return { id: await sendAndKeep(db, chat, eveningMessage(s.day, gender), null, true) };
    case 'noon': {
      // A reply to yesterday evening's message (the one that has the list of habits).
      const quoted = s.day === 0 ? await sentId(db, p.id, 'day1_tasks', 0) : await sentId(db, p.id, 'eve', s.day - 1);
      return { id: await sendAndKeep(db, chat, noonReminder(s.day, gender), quoted, true) };
    }
    case 'weigh_final':
      return { id: await sendAndKeep(db, chat, weighFinalMorning(gender), null, true) };
    case 'weigh_chase': {
      const base = await db.from('challenge_schedule').select('sent_at').eq('participant_id', p.id).eq('kind', 'weigh_final').maybeSingle();
      const since = (base.data?.sent_at as string | undefined) ?? s.due_at;
      if (p.end_weight != null || (await clientWroteAfter(db, chat, since))) return { id: null, skip: 'answered' };
      return { id: await sendAndKeep(db, chat, WEIGH_CHASE, null, true) };
    }
    case 'finish_check': {
      if (p.end_weight != null) return { id: null, skip: 'finish sent by weight' };
      const id = await sendAndKeep(db, chat, FINISH_NO_WEIGHT, null, true);
      if (id) await sendSummary(db, p);
      return { id };
    }
    default:
      return { id: null, skip: 'unknown kind' };
  }
}

/** The private message to Zigger: who finished, start, end, change. */
async function sendSummary(db: SupabaseClient, p: Row) {
  const phone = digits((await setting<string>(db, 'challenge_summary_phone')) ?? '');
  const text = finishSummary(p.full_name || p.first_name, (p.gender === 'f' ? 'f' : 'm') as Gender, p.start_weight, p.end_weight);
  if (phone) await sendChallengeText(`${phone}@c.us`, text);
  else await alertPartners(db, text);
}

/** The closing weight arrived: the end message by the result, and the summary to Zigger. */
async function maybeFinish(db: SupabaseClient, p: Row) {
  if (p.end_weight == null || p.status !== 'active' || p.paused_at) return;
  const { data: already } = await db.from('challenge_schedule').select('id').eq('participant_id', p.id).eq('kind', 'finish').maybeSingle();
  if (already) return;
  const { data: ready } = await db.from('challenge_schedule').select('status').eq('participant_id', p.id).eq('kind', 'weigh_final').maybeSingle();
  // Not before the closing weighing's time (also when that message itself was skipped, e.g. a pause).
  if (!ready || ready.status === 'pending' || ready.status === 'sending') return;
  // Claim first.
  const { error } = await db.from('challenge_schedule').insert({ participant_id: p.id, kind: 'finish', day: 0, due_at: new Date().toISOString(), status: 'sending' });
  if (error) return; // another run took it
  const gender = (p.gender === 'f' ? 'f' : 'm') as Gender;
  const lost = p.start_weight != null && p.end_weight < p.start_weight;
  // No start weight: we don't know, so nothing about "no loss".
  const id = await sendAndKeep(db, p.chat_id, lost || p.start_weight == null ? FINISH_LOST : finishNoLoss(gender), null, true);
  await db.from('challenge_schedule').update({ status: id ? 'sent' : 'failed', wa_message_id: id, sent_at: id ? new Date().toISOString() : null }).eq('participant_id', p.id).eq('kind', 'finish');
  if (id) {
    await sendSummary(db, p);
    await db.from('challenge_participants').update({ status: 'finished' }).eq('id', p.id);
  }
}

// ── The group's picture ──────────────────────────────────────────────────────

/** Our logo as the group's picture. A failure doesn't matter to the client: it's only logged. */
async function setLogo(chatId: string): Promise<boolean> {
  const form = new FormData();
  form.append('groupId', chatId);
  form.append('file', new Blob([Uint8Array.from(atob(LOGO_JPG), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }), 'logo.jpg');
  const res = await fetch(greenUrl('setGroupPicture'), { method: 'POST', body: form }).catch(() => null);
  const body = res ? ((await res.json().catch(() => ({}))) as Row) : {};
  const ok = !!res?.ok && body.setGroupPicture === true;
  console.log(`[challenge] logo ${chatId}: ${ok ? 'set' : `failed ${res?.status ?? ''} ${body.reason ?? body.message ?? ''}`}`);
  return ok;
}

/** The logo for the groups that are already open ({ job: 'challenge_logo' }, by hand). */
export async function challengeLogo(db: SupabaseClient) {
  const { data } = await db.from('challenge_participants').select('chat_id').eq('status', 'active');
  const result: Record<string, boolean> = {};
  for (const p of (data ?? []) as Row[]) result[p.chat_id] = await setLogo(p.chat_id);
  return result;
}

// ── Opening a group (from a one-off request in bot_settings) ─────────────────

interface OpenRequest { name?: string; phones?: string[]; participant?: Row }

/** Creates the group and its rows, and tells us. The caller has claimed it already; it's never tried again by itself. */
export async function createChallengeGroup(db: SupabaseClient, req: OpenRequest): Promise<{ chat_id?: string; invite?: string | null; error?: string }> {
  const fail = async (why: string, extra: Row = {}) => {
    console.error('[challenge] open failed', why);
    await alertPartners(db, `⚠️ אתגר: פתיחת הקבוצה "${req.name}" נכשלה. לא ננסה שוב לבד. בדקו בוואטסאפ אם הקבוצה בכל זאת נפתחה.`);
    return { ...extra, error: why };
  };
  const part = (req.participant ?? {}) as Row;
  const phones = [...new Set(((req.phones ?? []) as string[]).map(digits).filter(Boolean))];
  if (!req.name || !phones.length || !part.first_name || !part.phone || !part.start_date) return await fail('missing details');
  const res = await fetch(greenUrl('createGroup'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ groupName: req.name, chatIds: phones.map((p) => `${p}@c.us`) }),
  }).catch(() => null);
  const body = res ? ((await res.json().catch(() => ({}))) as Row) : {};
  if (!res?.ok || !body.chatId) return await fail(`createGroup ${res?.status ?? 'no response'}`);
  const chatId = body.chatId as string;
  const opened = { chat_id: chatId, invite: (body.groupInviteLink ?? null) as string | null };
  const g = await db.from('whatsapp_groups').upsert({ chat_id: chatId, name: req.name, user_id: null, kind: 'challenge', bot_enabled: true, draft_mode: false }, { onConflict: 'chat_id' });
  if (g.error) return await fail(`group row: ${g.error.message}`, opened);
  const q = await db.from('challenge_participants').upsert({
    chat_id: chatId, first_name: part.first_name, full_name: part.full_name ?? null, gender: part.gender ?? null, phone: digits(part.phone),
    hardest: part.hardest ?? null, start_weight: part.start_weight ?? null, start_date: part.start_date, is_test: !!part.is_test,
    group_opened_at: new Date().toISOString(),
  }, { onConflict: 'chat_id' });
  if (q.error) return await fail(`participant row: ${q.error.message}`, opened);
  const logo = await setLogo(chatId);
  // Someone who doesn't let others add him to groups isn't in it: one of us sends him the link.
  const info = await fetch(greenUrl('getGroupData'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ groupId: chatId }) })
    .then((x) => (x.ok ? x.json() : null)).catch(() => null) as Row | null;
  const missing = Array.isArray(info?.participants) && info!.participants.length < phones.length + 1;
  const link = opened.invite ?? info?.groupInviteLink ?? '';
  await alertPartners(db, `✅ נפתחה קבוצת אתגר "${req.name}". ההודעות הקבועות מתוזמנות לפי תאריך ההתחלה ${part.start_date}.${logo ? '' : ' הלוגו לא עלה, צריך לשים אותו ידנית.'}${missing ? `\n⚠️ לא כולם צורפו. בדקו מי חסר ושלחו לו את הקישור: ${link}` : ''}`);
  return opened;
}

/**
 * bot_settings.challenge_open_request = { name, phones: [..], participant: {...} } creates the group
 * through Green API and the participant's rows. One group per tick (Green API: one every 5 minutes).
 */
async function openRequested(db: SupabaseClient) {
  const key = 'challenge_open_request';
  const req = await setting<Row>(db, key);
  if (!req || req.done) return;
  // Cut in the middle (e.g. Green API never answered): we're told, and it isn't tried again.
  if (req.state === 'opening' && Date.now() - new Date(req.at).getTime() > 10 * MIN) {
    const { data: mine } = await db.from('bot_settings').update({ value: { ...req, state: 'failed', error: 'cut in the middle' } }).eq('key', key).eq('value->>state', 'opening').select('key');
    if (mine?.length) await alertPartners(db, `⚠️ אתגר: פתיחת הקבוצה "${req.name}" נקטעה באמצע. לא ננסה שוב לבד. בדקו בוואטסאפ אם הקבוצה נפתחה.`);
    return;
  }
  if (req.state) return;
  const save = (value: Row) => db.from('bot_settings').update({ value }).eq('key', key);
  // Claimed before the call, and never tried again by itself: a group that did open but whose answer
  // was lost must not open again and again (WhatsApp blocks numbers for that, and all our bots use it).
  const { data: mine } = await save({ ...req, state: 'opening', at: new Date().toISOString() }).is('value->>state', null).select('key');
  if (!mine?.length) return;
  const out = await createChallengeGroup(db, req);
  const { error, ...opened } = out;
  if (error) await save({ ...req, ...opened, state: 'failed', error, at: new Date().toISOString() });
  else await save({ done: true, state: 'done', ...opened, at: new Date().toISOString() });
}

// ── Silent for two days ──────────────────────────────────────────────────────

/** He hasn't written (or marked 👍) for 48 hours, during the 5 days: we're told, once. */
async function alertIfSilent(db: SupabaseClient, p: Row) {
  const now = Date.now();
  // From the first morning, or from when the group opened (a test group can open mid-week).
  const from = Math.max(atIsrael(p.start_date, '06:00').getTime(), new Date(p.group_opened_at).getTime());
  if (p.paused_at || p.end_weight != null || now < from + 48 * 60 * MIN || now > atIsrael(addDays(p.start_date, 5), '15:00').getTime()) return;
  const { data: last } = await db.from('whatsapp_messages').select('created_at').eq('chat_id', p.chat_id).eq('sender', 'client').order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (now - Math.max(from, last ? new Date(last.created_at).getTime() : 0) < 48 * 60 * MIN) return;
  // The unique key: only one alert for each participant.
  const { error } = await db.from('challenge_schedule').insert({ participant_id: p.id, kind: 'silent_alert', day: 0, due_at: new Date().toISOString(), status: 'sent', sent_at: new Date().toISOString() });
  if (error) return;
  await alertPartners(db, `⚠️ אתגר: ${p.full_name || p.first_name}${p.is_test ? ' (קבוצת בדיקה)' : ''} לא ענה כבר יומיים.`);
}

// ── The tick ─────────────────────────────────────────────────────────────────

export async function challengeTick(db: SupabaseClient) {
  const result = { opened: false, sent: 0, skipped: 0, expired: 0, failed: 0 };
  const hadRequest = await setting<Row>(db, 'challenge_open_request');
  if (hadRequest && !hadRequest.done && hadRequest.state !== 'failed') {
    await openRequested(db);
    result.opened = true;
  } else result.opened = await openNextSignup(db);

  const { data: participants } = await db.from('challenge_participants').select('*').eq('status', 'active');
  for (const p of (participants ?? []) as Row[]) {
    const { data: group } = await db.from('whatsapp_groups').select('bot_enabled, draft_mode, kind').eq('chat_id', p.chat_id).maybeSingle();
    if (!group || group.kind !== 'challenge') continue;
    await ensureSchedule(db, p);
    await maybeFinish(db, p);
    if (group.bot_enabled && !group.draft_mode) await alertIfSilent(db, p);

    // What is due now: anything older than STALE_MS is dropped, not sent.
    const now = Date.now();
    await db.from('challenge_schedule').update({ status: 'expired', detail: 'late' }).eq('participant_id', p.id).eq('status', 'pending').lt('due_at', new Date(now - STALE_MS).toISOString());
    const { data: due } = await db.from('challenge_schedule').select('*').eq('participant_id', p.id).eq('status', 'pending').lte('due_at', new Date(now).toISOString()).order('due_at');
    for (const s of (due ?? []) as Row[]) {
      // Re-read the pause and the bot's switches right before sending.
      const { data: fresh } = await db.from('challenge_participants').select('*').eq('id', p.id).maybeSingle();
      const { data: g2 } = await db.from('whatsapp_groups').select('bot_enabled, draft_mode').eq('chat_id', p.chat_id).maybeSingle();
      if (!fresh || fresh.paused_at || fresh.status !== 'active' || !g2?.bot_enabled || g2.draft_mode) {
        await db.from('challenge_schedule').update({ status: 'skipped', detail: fresh?.paused_at ? 'paused' : 'off' }).eq('id', s.id).eq('status', 'pending');
        result.skipped++;
        continue;
      }
      // Claim.
      const { data: claimed } = await db.from('challenge_schedule').update({ status: 'sending' }).eq('id', s.id).eq('status', 'pending').select('id');
      if (!claimed?.length) continue;
      const out = await sendOne(db, fresh, s);
      if (out.skip) {
        await db.from('challenge_schedule').update({ status: 'skipped', detail: out.skip }).eq('id', s.id);
        result.skipped++;
      } else if (out.id) {
        await db.from('challenge_schedule').update({ status: 'sent', wa_message_id: out.id, sent_at: new Date().toISOString() }).eq('id', s.id);
        result.sent++;
      } else {
        await db.from('challenge_schedule').update({ status: 'failed', detail: 'send failed' }).eq('id', s.id);
        result.failed++;
        await alertPartners(db, `⚠️ אתגר: ההודעה "${s.kind}" ל${p.first_name} לא נשלחה (כשל בשליחה).`);
      }
    }
  }
  return result;
}
