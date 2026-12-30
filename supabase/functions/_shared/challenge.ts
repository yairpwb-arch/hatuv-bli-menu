// The 5-day challenge bot (Imri): its own prompt, tags, emergencies, pause, sending and time helpers.
// Fully separate from the clients' bot: it never calls buildPrompt, never loads the lessons, the
// examples or the app's data, and never loads RULES_WITH_SKILL. The webhook sends a group with
// kind = 'challenge' here BEFORE any of the coaching code runs.
//
// Prompt: parts 1-2 are CHALLENGE_PROMPT (generated from the approved .md), part 3 is YAIR_SKILL
// and its checker (lintVoice runs inside runModel for every @g.us chat).

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { runModel } from '../whatsapp-webhook/brain.ts';
import type { PromptParts, Img } from '../whatsapp-webhook/brain.ts';
import { YAIR_SKILL } from '../whatsapp-webhook/voiceSkill.ts';
import { CHALLENGE_PROMPT } from './challengePrompt.ts';
import { setting } from './botkit.ts';
import { deliver, digits, readChat, reactToLatest, sendTyping, sleep } from './wa.ts';
import type { Gender } from './challengeMessages.ts';
import { recordSendFailure } from './sendFailures.ts';

type Row = Record<string, any>;

const GREEN_API_URL = Deno.env.get('GREEN_API_URL') ?? '';
const ID_INSTANCE = Deno.env.get('GREEN_ID_INSTANCE') ?? '';
const API_TOKEN = Deno.env.get('GREEN_API_TOKEN') ?? '';
export const greenUrl = (method: string) => `${GREEN_API_URL}/waInstance${ID_INSTANCE}/${method}/${API_TOKEN}`;

/** A message from the client in a live conversation is answered after this (messages in a row = one answer). */
export const CHALLENGE_WAIT_MS = 10_000;

// ── Time (Israel) ─────────────────────────────────────────────────────────────

/** Minutes Israel is ahead of UTC at this instant. */
function ilOffsetMin(d: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - d.getTime()) / 60000);
}
/** "2027-01-10" + "20:00" (Israel) → the UTC instant. */
export function atIsrael(date: string, hhmm: string): Date {
  const guess = new Date(`${date}T${hhmm}:00Z`);
  return new Date(guess.getTime() - ilOffsetMin(guess) * 60000);
}
export const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/** Today's date and weekday (0 = Sunday) in Israel. */
export function israelNow(d = new Date()) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
      .formatToParts(d).map((x) => [x.type, x.value]),
  );
  return { date: `${p.year}-${p.month}-${p.day}`, weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday), minutes: Number(p.hour) * 60 + Number(p.minute) };
}
/** 0 = the first Sunday … 4 = Thursday, 5 = the Friday weighing; <0 before; >5 after. */
export function programDay(startDate: string, now = new Date()): number {
  const a = Date.parse(`${israelNow(now).date}T00:00:00Z`);
  const b = Date.parse(`${startDate}T00:00:00Z`);
  return Math.round((a - b) / 86400000);
}

// ── Sending (own copy: wa.ts is shared with the clients' bot and stays untouched) ──

/** Sends one message (quoting another one if asked); the message id, or null on failure. */
export async function sendChallengeText(chatId: string, message: string, quotedMessageId?: string | null): Promise<string | null> {
  const res = await fetch(greenUrl('sendMessage'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chatId, message, ...(quotedMessageId ? { quotedMessageId } : {}) }),
  }).catch(() => null);
  if (!res?.ok) {
    const error = res ? await res.text().catch(() => '') : '';
    console.error('[challenge] send failed', res?.status, error);
    await recordSendFailure({ chat_id: chatId, status: res?.status ?? 0, error, source: 'challenge', text: message });
    return null;
  }
  const data = (await res.json().catch(() => ({}))) as { idMessage?: string };
  return data.idMessage ?? null;
}

/**
 * How a row in whatsapp_messages is marked (sender_name) when it isn't part of the conversation:
 * a fixed message is not an answer to him, and an emoji on our message is not something to answer.
 */
const SCHEDULED = 'scheduled';
const REACTION = 'reaction';

/** Sends from the bot and keeps it in the chat history as the bot's message. */
export async function sendAndKeep(db: SupabaseClient, chatId: string, text: string, quotedMessageId?: string | null, scheduled = false): Promise<string | null> {
  const id = await sendChallengeText(chatId, text, quotedMessageId);
  if (!id) return null;
  // Green API's own notice of this message may be saved first: a fixed message's mark is written over it.
  const { error } = await db
    .from('whatsapp_messages')
    .upsert(
      { chat_id: chatId, user_id: null, sender: 'bot', text, type: 'text', wa_message_id: id, ...(scheduled ? { sender_name: SCHEDULED } : {}) },
      { onConflict: 'wa_message_id', ignoreDuplicates: !scheduled },
    );
  if (error) console.error('[challenge] save failed', error.message);
  return id;
}

/** A private message to both of us (and only us). */
export async function alertPartners(db: SupabaseClient, text: string) {
  const phones = ((await setting<string[]>(db, 'challenge_alert_phones')) ?? []).map(digits).filter(Boolean);
  for (const p of phones) await sendChallengeText(`${p}@c.us`, text);
}

// ── Tags ──────────────────────────────────────────────────────────────────────

export const TAG_URGENT = '[העבר דחוף]';
export const TAG_HEALTH = '[העבר בריאות]';
export const TAG_HANDOFF = '[העבר]';
/** However the model writes it: [משקל 82.4], [משקל: 82.4], [משקל 82.4 ק"ג]. */
const WEIGHT_TAG = /\[משקל[^\]0-9]*([0-9]{2,3}(?:[.,][0-9]{1,2})?)?[^\]]*\]/g;
const REACTION_RE = /\[תגובה\s*([^\]\s]+)\s*\]/g;
const REACTIONS = ['👌', '💪', '💪🏻', '🙏', '🙏🏼', '🔥', '🙌'];

export interface ChallengeReply {
  parts: string[];
  /** urgent > health > handoff */
  tag: 'urgent' | 'health' | 'handoff' | null;
  reaction: string | null;
  weight: number | null;
  silent: boolean;
}

/** The model's text → messages and tags. No tag ever reaches the client. */
export function parseChallengeReply(text: string): ChallengeReply {
  const reactionMatch = [...text.matchAll(REACTION_RE)].map((m) => m[1]).find((r) => REACTIONS.includes(r)) ?? null;
  const weightText = [...text.matchAll(WEIGHT_TAG)].map((m) => m[1]).find(Boolean);
  const weight = weightText ? Number(weightText.replace(',', '.')) : null;
  const tag = text.includes(TAG_URGENT) ? 'urgent' : text.includes(TAG_HEALTH) ? 'health' : /\[העבר[^\]]*\]/.test(text) ? 'handoff' : null;
  const silent = text.includes('[שקט]');
  const clean = text
    .replace(REACTION_RE, '')
    .replace(WEIGHT_TAG, '')
    .replace(/\[העבר[^\]]*\]/g, '') // any hand-off tag, known or not: never shown to the client
    .replace('[שקט]', '')
    .trim();
  const all = clean.split(/\n\s*---\s*\n/).map((s) => s.trim()).filter(Boolean);
  const parts = all.length > 8 ? [...all.slice(0, 7), all.slice(7).join('\n')] : all;
  return { parts: silent ? [] : parts, tag, reaction: reactionMatch, weight, silent };
}

// ── Emergencies: decided in code, before and besides the model ───────────────

// Up to 3 words between ("כואב לי קצת בחזה"), inside one sentence. "לחץ חזה" with no ב is an exercise.
const EMERGENCY_MEDICAL = [
  /(כאב|כאבים|כואב|כואבת|לחץ|לוחץ|לוחצת|דקירה|דקירות|דוקר|מועקה|תעוקה)(\s+[^\s,.!?]+){0,3}\s+(בחזה|ובחזה|החזה|בלב)/,
  /החזה\s+שלי\s+(כואב|לוחץ)|צד\s+שמאל\s+של\s+החזה/,
  /(כואב|לוחץ|דוקר)\s+לי\s+הלב(?!\s+(ל|ש|על))/,
  /(קשה|מתקשה|לא\s+מצליחה?|לא\s+יכולה?)(\s+לי)?\s+לנשום|קוצר\s+נשימה|לא\s+נוש(ם|מת)\s+(טוב|כמו\s+שצריך)|אין\s+לי\s+אווי?ר/,
  /התעל[פף]|חשך\s+לי\s+בעיניים|מתעל(ף|פת)(?!\s+(על|מהטעם))|איבדתי\s+(את\s+ה)?הכרה/,
];
const EMERGENCY_SELF = [
  /לא\s+רוצה\s+(יותר\s+)?לחיות|נמאס\s+לי\s+(לחיות|מהחיים)|אין\s+לי\s+כו?ח\s+לחיות|(רוצה|בא\s+לי|מתחשק\s+לי|עדיף\s+לי)\s+למות(?!\s+(מצחוק|מבושה|מהבושה|על))/,
  /להתאבד(?!\s+על)|התאבדות|אובדני|לפגוע\s+בעצמי|לגמור\s+עם\s+(עצמי|החיים)|לסיים\s+את\s+החיים|לשים\s+סוף\s+לחיים|אין\s+(לי\s+)?טעם\s+לחיות/,
];
/** A safety net on top of the model's judgement (Yoav approves the lists). */
const HEALTH_WORDS =
  /סחרחור|מסוחרר|חולשה\s+חזקה|סוכרת|הי?ריון|מניקה|הנקה|לחץ\s+דם|(בעיה|בעיות)\s+בלב|מחלת\s+לב|כליות|הקאתי|מקיאה?(?![א-ת])|להקיא|משלשל|אני\s+(צם|צמה|בצום)(?![א-ת])|לא\s+אכלתי\s+(כבר\s+)?(יומיים|שלושה\s+ימים)|(אני|הייתי)\s+חולה(?!\s+(על|מת))|יש\s+לי\s+חום|חום\s+גבוה|תרופ|אנטיביוטיקה/;

export type Emergency = { kind: 'medical' | 'self' } | null;
export function detectEmergency(text: string): Emergency {
  if (EMERGENCY_SELF.some((r) => r.test(text))) return { kind: 'self' };
  if (EMERGENCY_MEDICAL.some((r) => r.test(text))) return { kind: 'medical' };
  return null;
}
export const looksHealth = (text: string) => HEALTH_WORDS.test(text);

/** The fixed answer, from code (not from the model): used when the message is an emergency. */
export function emergencyText(kind: 'medical' | 'self', gender: Gender): string {
  const m = gender === 'f';
  return kind === 'self'
    ? `אנחנו איתך. ${m ? 'תתקשרי' : 'תתקשר'} עכשיו לער״ן בטלפון 1201 או למד״א בטלפון 101. עדכנו את היאירים.`
    : `${m ? 'תפני' : 'תפנה'} עכשיו למד״א בטלפון 101. עדכנו את היאירים.`;
}

// ── Pause ─────────────────────────────────────────────────────────────────────

/** Written first, before the answer or the alert, so no scheduled message slips out in between. */
export async function pauseParticipant(db: SupabaseClient, participantId: string, reason: string) {
  await db.from('challenge_participants').update({ paused_at: new Date().toISOString(), paused_reason: reason }).eq('id', participantId).is('paused_at', null);
}

// ── The prompt ────────────────────────────────────────────────────────────────

const ADDENDUM = `# תוספת טכנית (מהמערכת)
- כשהמתאמן שולח את המשקל שלו (מספר בכתב או תמונה של המשקל), הוסף בסוף התשובה תגית עם המספר, כך: [משקל 82.4]. מספר עשרוני עם נקודה. אם אי אפשר לקרוא את המספר בתמונה, בקש בפשטות לשלוח שוב, בלי תגית.
- התגיות [משקל ...], [תגובה ...] ו-[העבר ...] מוסרות אוטומטית לפני שהודעה יוצאת למתאמן.
- ההודעות הקבועות (פתיחה, משימות, תזכורות, שקילות, סיום) המערכת שולחת לבד. לא שולחים אותן.
- השם של המתאמן: לא כותבים אותו בכל תשובה (בקשת השותפים, 30.12.2026). ברירת המחדל היא בלי שם. אם השם כבר מופיע באחת ההודעות האחרונות שלך בשיחה, לא כותבים אותו שוב. מותר רק לעיתים רחוקות, ברגע רציני או בהישג גדול. זה גובר על חלק 3.`;

export const challengeSystem = () => `${CHALLENGE_PROMPT}\n\n${ADDENDUM}\n\n# חלק 3: צורת הדיבור\n${YAIR_SKILL}`;

const dayLabel = (startDate: string): string => {
  const d = programDay(startDate);
  if (d < 0) return 'לפני יום ראשון: עוד אין משימות, מתחילים בראשון.';
  // Only before the first day: from the first day on, the tasks are there.
  if (d <= 4) return `יום ${d + 1} בליווי (${['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי'][d]}).`;
  if (d === 5) return 'שישי: שקילת סיום.';
  return 'הליווי הסתיים.';
};

async function chatHistory(db: SupabaseClient, chatId: string): Promise<string> {
  const { data } = await db.from('whatsapp_messages').select('sender, text, type, created_at').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(40);
  return ((data ?? []) as Row[])
    .reverse()
    .map((m) => `${m.sender === 'bot' ? 'אימרי' : m.sender === 'coach' ? 'מאמן (היאירים)' : 'מתאמן'}: ${m.type === 'image' ? '[תמונה] ' : ''}${m.text ?? ''}`)
    .join('\n');
}

/** When the bot last answered him (a fixed message isn't an answer), at most a day back. */
async function lastAnswerAt(db: SupabaseClient, chatId: string): Promise<string> {
  const dayAgo = new Date(Date.now() - 86_400_000).toISOString();
  const { data } = await db.from('whatsapp_messages').select('created_at').eq('chat_id', chatId).eq('sender', 'bot')
    .or(`sender_name.is.null,sender_name.neq.${SCHEDULED}`).order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data?.created_at && data.created_at > dayAgo ? data.created_at : dayAgo;
}

/** Everything he wrote since the bot's last answer (not emojis on our messages). */
async function unansweredText(db: SupabaseClient, chatId: string): Promise<string> {
  const { data } = await db.from('whatsapp_messages').select('text, sender_name').eq('chat_id', chatId).eq('sender', 'client').gt('created_at', await lastAnswerAt(db, chatId)).order('created_at').limit(30);
  return ((data ?? []) as Row[]).filter((m) => m.sender_name !== REACTION).map((m) => m.text ?? '').join('\n');
}

/** The client's photos since the bot's last answer (the bot looks at them like a coach). */
async function recentPhotos(db: SupabaseClient, chatId: string): Promise<Img[]> {
  const { data } = await db.from('whatsapp_messages').select('media_url').eq('chat_id', chatId).eq('sender', 'client').eq('type', 'image').not('media_url', 'is', null)
    .gt('created_at', await lastAnswerAt(db, chatId)).order('created_at', { ascending: false }).limit(3);
  const out: Img[] = [];
  for (const m of ((data ?? []) as Row[]).reverse()) {
    const res = await fetch(m.media_url).catch(() => null);
    if (!res?.ok) continue;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length > 4_000_000) continue;
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const type = (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0];
    out.push({ media_type: type, data: btoa(bin) } as Img);
  }
  return out;
}

/** The partners' choice (29.12.2026): the same model as the clients' bot. */
export const challengeModel = async (db: SupabaseClient) => (await setting<string>(db, 'challenge_model')) ?? 'gpt-6.1-terra';

/** testChat: a conversation given as text, instead of the group's (challengeEval.ts). */
export async function buildChallengePrompt(db: SupabaseClient, p: Row, paused: boolean, testChat?: string): Promise<PromptParts> {
  const now = new Date().toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
  const [history, images] = testChat != null ? [testChat, [] as Img[]] : await Promise.all([chatHistory(db, p.chat_id), recentPhotos(db, p.chat_id)]);
  const facts = [
    `שם: ${p.first_name}`,
    `מגדר: ${p.gender === 'f' ? 'אישה' : p.gender === 'm' ? 'גבר' : 'לא ידוע (נוסח שמתאים לשניהם)'}`,
    `היום בליווי: ${dayLabel(p.start_date)}`,
    p.hardest ? `מה הכי קשה לו (מהטופס): ${p.hardest}` : null,
    p.start_weight != null ? `משקל התחלה: ${p.start_weight}` : null,
    paused ? `ההודעות הקבועות עצורות כרגע (${p.paused_reason ?? 'סיבה לא ידועה'}): עונים על שאלות, לא מעודדים לבצע הרגלים, לא מזכירים משימות ולא מבקשים להישקל.` : null,
  ].filter(Boolean).join('\n');
  return {
    system: challengeSystem(),
    user:
      `# עכשיו\n${now}\n\n# המתאמן\n${facts}\n\n# השיחה בקבוצה (האחרונה בסוף)\n${history || '(אין עדיין הודעות)'}\n\n` +
      (images.length ? `התמונות שהמתאמן שלח מאז ההודעה האחרונה שלך מצורפות (${images.length}, לפי הסדר). ` : '') +
      'כתוב את התשובה שלך לכל ההודעות שהמתאמן שלח מאז ההודעה האחרונה שלך (לא רק לאחרונה). רק את הטקסט שיישלח, בלי הסברים.',
    images,
  };
}

// ── One incoming message from the client ─────────────────────────────────────

/**
 * The client wrote in a challenge group (already saved). Waits a few seconds so messages in a row
 * get one answer, then answers: emergencies from code, the rest from the model.
 */
export async function answerClient(db: SupabaseClient, p: Row, at: string, text: string, waId: string | null) {
  const chatId = p.chat_id as string;
  const gender = (p.gender === 'f' ? 'f' : 'm') as Gender;
  const emergency = detectEmergency(text);

  // What came after his message: another one of his (that run answers everything), or one of us / the
  // bot already answering him. A fixed message of ours and an emoji of his don't count.
  const since = async (): Promise<'client' | 'answered' | null> => {
    const { data } = await db.from('whatsapp_messages').select('sender, sender_name, created_at, wa_message_id').eq('chat_id', chatId).in('sender', ['client', 'coach', 'bot']).gte('created_at', at).limit(50);
    const t = new Date(at).getTime();
    const later = ((data ?? []) as Row[]).filter((m) => {
      if (m.sender_name === SCHEDULED || m.sender_name === REACTION) return false;
      const mt = new Date(m.created_at).getTime();
      return mt > t || (mt === t && m.sender === 'client' && (m.wa_message_id ?? '') > (waId ?? ''));
    });
    return later.some((m) => m.sender === 'client') ? 'client' : later.length ? 'answered' : null;
  };

  let before: 'client' | 'answered' | null = null;
  if (!emergency) {
    await sleep(CHALLENGE_WAIT_MS);
    before = await since();
    if (before === 'client') return; // the newer message's run answers both
  }

  // Fresh state: paused? switched off?
  const { data: fresh } = await db.from('challenge_participants').select('*').eq('id', p.id).maybeSingle();
  const { data: group } = await db.from('whatsapp_groups').select('bot_enabled, draft_mode').eq('chat_id', chatId).maybeSingle();
  if (!fresh) return;
  const who = `${fresh.full_name || fresh.first_name}${fresh.is_test ? ' (קבוצת בדיקה)' : ''}`;
  if (fresh.status === 'stopped' || !group?.bot_enabled || group.draft_mode) {
    // The bot is off here and stays quiet, but an emergency still reaches us.
    if (emergency) await alertPartners(db, `🚨 אתגר, דחוף: ${who}

כתב:
${text}

הבוט כבוי בקבוצה הזו ולא ענה לו. צריך להתקשר אליו עכשיו.`);
    return;
  }

  if (emergency) {
    // Fixed answer and an alert to both of us, from code. Pause first.
    await pauseParticipant(db, p.id, emergency.kind === 'self' ? 'חירום: פגיעה עצמית' : 'חירום רפואי');
    const answered = await sendAndKeep(db, chatId, emergencyText(emergency.kind, gender));
    await alertPartners(db, `🚨 אתגר, דחוף: ${who}\n\nכתב:\n${text}\n\n${answered ? `הבוט ענה בהודעה קבועה (מד״א 101${emergency.kind === 'self' ? ' / ער״ן 1201' : ''}).` : 'ההודעה של הבוט אליו לא נשלחה! צריך להתקשר אליו עכשיו.'} ההודעות הקבועות נעצרו.`);
    return;
  }

  // Everything he wrote that wasn't answered yet: "יש לי סחרחורת" and then "מה לעשות?" is one matter.
  const asked = (await unansweredText(db, chatId)) || text;
  const health = looksHealth(asked);

  /** Pause first, then tell both of us. */
  const handOver = async (tag: 'urgent' | 'health' | 'handoff', botSaid: string) => {
    if (tag !== 'handoff') await pauseParticipant(db, p.id, tag === 'urgent' ? 'העברה דחופה' : 'נושא בריאותי');
    const head = tag === 'urgent' ? '🚨 אתגר, דחוף' : tag === 'health' ? '⚠️ אתגר, בריאות' : '⚠️ אתגר, העברה';
    await alertPartners(
      db,
      `${head}: ${who}\n\nכתב:\n${asked}\n\n${botSaid}${tag === 'handoff' ? '' : '\n\nההודעות הקבועות נעצרו עד שאחד מכם מאשר להמשיך.'}`,
    );
  };

  // One of us already answered him: the bot stays out, but a health matter still pauses.
  if (before === 'answered') {
    if (health) await handOver('health', 'הבוט לא ענה, כי כבר ענו לו בקבוצה.');
    return;
  }

  await readChat(chatId);
  await sendTyping(chatId, 6000);
  const prompt = await buildChallengePrompt(db, fresh, !!fresh.paused_at);
  const model = await challengeModel(db);
  let out: { text: string; refused: boolean };
  let problem = '';
  try {
    out = await runModel(db, prompt, { model, chatId, userId: null });
    problem = out.refused ? 'המודל סירב' : !out.text.trim() ? 'תשובה ריקה' : '';
  } catch (e) {
    console.error('[challenge] model failed', e instanceof Error ? e.message : e);
    out = { text: '', refused: false };
    problem = 'תקלה במודל';
  }

  // He wrote more meanwhile: that message's run answers everything (and hands over if needed).
  const meanwhile = await since();
  if (meanwhile === 'client') return;

  // No answer at all: never silence without telling us.
  if (problem) {
    await handOver(health ? 'health' : 'handoff', `הבוט לא הצליח לענות (${problem}). צריך לענות לו.`);
    return;
  }
  const reply = parseChallengeReply(out.text);
  const tag = reply.tag === 'urgent' ? 'urgent' : reply.tag === 'health' || health ? 'health' : reply.tag;

  // Handed over even when one of us wrote in the meantime; only the bot's answer is dropped then.
  const send = meanwhile !== 'answered';
  if (tag) await handOver(tag, send && reply.parts.length ? `הבוט ענה:\n${reply.parts.join('\n')}` : 'הבוט לא ענה.');
  if (!send) return;

  if (reply.reaction) await reactToLatest(db, chatId, reply.reaction);
  if (reply.parts.length) await deliver(db, chatId, null, reply.parts, true);

  // A weight he sent: the start (before / on the first Sunday) or the end (the closing Friday).
  if (reply.weight && reply.weight >= 30 && reply.weight <= 300) {
    const d = programDay(fresh.start_date);
    // Forgot on Sunday: Monday morning's weight is the start (as the prompt tells him).
    if (d <= 0 || (d === 1 && fresh.start_weight == null)) await db.from('challenge_participants').update({ start_weight: reply.weight }).eq('id', p.id);
    else if (d >= 5) await db.from('challenge_participants').update({ end_weight: reply.weight }).eq('id', p.id);
  }
}

// ── The webhook's entry for a challenge group ────────────────────────────────

export interface ChallengeIncoming {
  chatId: string;
  type: string; // Green API typeWebhook
  senderPhone: string;
  senderName: string | null;
  text: string | null;
  msgType: 'text' | 'image' | 'other';
  mediaUrl: string | null;
  waId: string | null;
  at: string;
}

/** Saves the message and, if the client wrote it, answers. Nothing from the coaching code runs. */
export async function handleChallengeMessage(db: SupabaseClient, a: ChallengeIncoming) {
  const { data: p } = await db.from('challenge_participants').select('*').eq('chat_id', a.chatId).maybeSingle();
  // A group marked as a challenge but without a participant: keep nothing, say nothing.
  if (!p) return;

  // 👍 on our message (we ask for it): kept, but there's nothing to answer.
  const isReaction = a.text === '[reactionMessage]';

  // Only the participant's own phone is "the client"; everyone else in the group is one of us.
  const sender = a.type === 'outgoingAPIMessageReceived' ? 'bot'
    : a.type === 'outgoingMessageReceived' ? 'coach'
    : a.senderPhone === digits(p.phone) ? 'client' : 'coach';

  const { error } = await db.from('whatsapp_messages').upsert({
    chat_id: a.chatId, user_id: null, sender, sender_phone: a.senderPhone || null, sender_name: isReaction ? REACTION : a.senderName,
    text: isReaction ? '[סימן אימוג׳י על הודעה]' : a.text, type: a.msgType, media_url: a.mediaUrl, wa_message_id: a.waId, created_at: a.at,
  }, { onConflict: 'wa_message_id', ignoreDuplicates: true });
  if (error) console.error('[challenge] save failed', error.message);

  if (isReaction || sender !== 'client' || a.type !== 'incomingMessageReceived' || !a.text) return;
  await answerClient(db, p, a.at, a.text, a.waId);
}
