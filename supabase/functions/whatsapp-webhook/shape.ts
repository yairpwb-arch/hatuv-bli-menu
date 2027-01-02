// The shape of an answer in the trainees' groups: a short burst (2–3 messages) or one longer message.
// The partners, 2.1.2027: not only short messages, one after the other; sometimes just one, longer.
// The code chooses, not the model (a model left alone writes the same way every time): never two
// bursts in a row, and about half of each. The model is told the shape, and the linter reads it.
//
// bot_settings.reply_shape: { on: true } = every trainee's group; { groups: [chat_id] } = only these.
// Without it nothing here runs. The 5-day challenge doesn't pass a shape, so it isn't affected.

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { setting } from '../_shared/botkit.ts';
import { lintModeOf, lintVoice, voiceLines } from './voiceSkill.ts';

export type Shape = 'burst' | 'one';
export const BURST_MAX = 3;
/** After one message, a burst this often (after a burst: never). Gives about 45% bursts. */
const BURST_CHANCE = 0.8;
/** The fixed answers to "did you weigh in?" keep their own message, whatever the shape. */
const FIXED = ['חבל, חשוב שתזכור לפעם הבאה', 'מעולה, פעם הבאה תעדכן באפליקציה'];

type Msg = { sender: string; text: string | null; created_at: string };

/** How the bot wrote last time; null = not enough to tell. Newest message first. */
export function lastShape(newestFirst: Msg[]): Shape | null {
  const isText = (m: Msg) => !!m.text && !m.text.startsWith('[סימנת');
  const from = newestFirst.findIndex((m) => m.sender === 'bot' && isText(m));
  if (from < 0) return null;
  let count = 0;
  let at = new Date(newestFirst[from].created_at).getTime();
  for (const m of newestFirst.slice(from)) {
    if (m.sender !== 'bot' || at - new Date(m.created_at).getTime() > 60_000) break;
    at = new Date(m.created_at).getTime();
    if (isText(m) && !FIXED.some((f) => m.text!.startsWith(f))) count++;
  }
  return count > 1 ? 'burst' : 'one';
}

export const nextShape = (last: Shape | null, random = Math.random()): Shape => (last === 'burst' || random >= BURST_CHANCE ? 'one' : 'burst');

/** The shape for the next answer in this group, or undefined where it isn't switched on. */
export async function pickShape(db: SupabaseClient, chatId: string): Promise<Shape | undefined> {
  const s = await setting<{ on?: boolean; groups?: string[] }>(db, 'reply_shape');
  if (!chatId.endsWith('@g.us') || !(s?.on || s?.groups?.includes(chatId))) return undefined;
  const { data } = await db.from('whatsapp_messages').select('sender, text, created_at').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(20);
  return nextShape(lastShape((data ?? []) as Msg[]));
}

const KEEP =
  'לא מאריכים סתם: אם מספיקות כמה מילים ("מעולה 💪🏻"), כותבים רק אותן. ' +
  'התגיות ([העבר], [שקט], [תגובה] והשאר) כרגיל. התשובה הקבועה לשאלה "היי זכרת להישקל הבוקר?" נשארת מילה במילה, בהודעה נפרדת משלה.';
const TASK: Record<Shape, string> = {
  one:
    'הפעם עונים בהודעה אחת, בלי --- באמצע. 2 עד 4 משפטים קצרים ומחוברים, בערך 20 עד 50 מילים, עם ירידת שורה אם צריך. ' +
    'אותו קול ואותן מילים של יאיר, כמו שהוא כותב כשהוא מסביר משהו ברצף אחד. לא פסקה רשמית, בלי רשימה, בלי כותרת ובלי סיכום בסוף. ',
  burst: `הפעם עונים ברצף של 2 עד ${BURST_MAX} הודעות קצרות, עם --- ביניהן. לא יותר מ-${BURST_MAX}. אם יש יותר מה להגיד, מאחדים או מוותרים על הפחות חשוב. `,
};
/** Goes at the end of the prompt: it overrides only the length and the number of messages. */
export const shapeTask = (shape: Shape) =>
  `\n\n# הצורה של התשובה הזו\nזה גובר על הסקיל ועל המשימה, רק בעניין האורך ומספר ההודעות.\n${TASK[shape]}${KEEP}`;

const split = (answer: string) => answer.split(/\n\s*---\s*\n/).map((s) => s.trim()).filter((s) => voiceLines(s).trim());
const isFixed = (part: string) => FIXED.some((f) => part.startsWith(f));
const words = (s: string) => voiceLines(s).split(/\s+/).filter(Boolean).length;

/** The linter's findings for this shape. */
export function lintShape(answer: string, shape: Shape): string[] {
  const mode = lintModeOf(answer);
  const parts = split(answer).filter((p) => !isFixed(p));
  if (shape === 'burst') {
    const issues = lintVoice(voiceLines(answer), mode);
    if (parts.length > BURST_MAX) issues.push(`${parts.length} הודעות. הפעם עד ${BURST_MAX}.`);
    return issues;
  }
  const own = parts.join('\n');
  // The fixed answer is checked as before; ours without the limits that are only for short messages.
  const issues = lintVoice(voiceLines(own), mode === 'chat' ? 'long' : mode);
  if (parts.length > 1) issues.push(`${parts.length} הודעות. הפעם הודעה אחת, בלי --- באמצע.`);
  if (mode === 'chat' && words(own) > 60) issues.push(`${words(own)} מילים בהודעה אחת. עד 50.`);
  return issues;
}

/** At most one message (or three); what's over joins the last one, so nothing is lost. */
export function maxPartsFor(answer: string, shape: Shape): number {
  return (shape === 'one' ? 1 : BURST_MAX) + (split(answer).some(isFixed) ? 1 : 0);
}
