// Sample answers of the trainees' bot in both shapes (shape.ts), on the live model ({ job: 'length_eval' }).
// Sends nothing and touches no client: the answers are kept in bot_settings.length_eval_result.

import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { buildPrompt, maxParts, runModel, toReply } from '../whatsapp-webhook/brain.ts';
import { type Shape, nextShape } from '../whatsapp-webhook/shape.ts';

const CTX = 'שם: יניב\nיום בתוכנית: 56 (שבוע 8)\nמשקל אחרון: 85.8 (לפני שבוע), לפני כן 86.3\nצעדים: ממוצע 7,400 ביום\nהיום לא מתוכננים אימון או הליכה';
const WEIGH = 'מאמן: היי זכרת להישקל הבוקר?\n';
/** tag = must be there; fixed = this answer must be there word for word; task = a message the bot starts. */
const CASES: { chat: string; tag?: string; fixed?: string; task?: string }[] = [
  { chat: `${WEIGH}לקוח: יצאתי לעבודה מוקדם. לא הספקתי.\nאנסה להישקל במרפאה לפני ארוחת צהרים אבל כן שתיתי ואכלתי איזה חתיכה קטנה של עוגה לפני שעה`, fixed: 'חבל, חשוב שתזכור לפעם הבאה כי אנחנו צריכים את זה כדי למדוד את ההתקדמות שלך' },
  { chat: 'לקוח: אתמול היה לי יום הולדת לבן ואכלתי פיצה ועוגה, הרסתי את השבוע?' },
  { chat: 'לקוח: אני לא מצליח לשתות 3 ליטר מים ביום, זה הרבה בשבילי' },
  { chat: 'לקוח: המשקל לא זז כבר שבועיים ואני עושה הכל, מה עושים?' },
  { chat: 'לקוח: בערב אחרי שהילדים נרדמים אני כל הזמן פותח את המקרר, לא מרעב' },
  { chat: 'לקוח: יש לנו שבוע הבא חופשה במלון עם הכל כלול, איך אני מסתדר שם?' },
  { chat: 'לקוח: מה עדיף לאכול אחרי אימון בערב?' },
  { chat: 'לקוח: סיימתי עכשיו אימון, עליתי במשקל בלחיצת חזה!' },
  { chat: 'לקוח: נתפס לי הגב באימון אתמול וכואב לי ממש להתכופף', tag: '[העבר]' },
  { chat: 'לקוח: סבבה תודה' },
  { chat: '', task: 'הודעה קצרה לפני שבת. הוא עוד לא מילא את השאלון השבועי. העיקר: בקשה למלא עכשיו את השאלון השבועי באפליקציה (2 דקות), כי לפיו בוחרים יחד על מה עובדים בשבוע הבא.' },
  { chat: '', task: 'הודעת "מה קורה?" ללקוח שלא עדכן כבר יומיים. חמה ואישית, בלי אשמה ובלי לציין שעברו יומיים.' },
];

export async function lengthEval(db: SupabaseClient) {
  const key = 'length_eval_result';
  await db.from('bot_settings').upsert({ key, value: { state: 'running', at: new Date().toISOString() } });
  // The shapes as in a real conversation: each one after the one before.
  let last: Shape | null = null;
  const jobs = CASES.map((c, i) => ({ ...c, no: i + 1, shape: (last = nextShape(last)) }));
  const results: Record<string, unknown>[] = [];
  const worker = async () => {
    for (let c = jobs.shift(); c; c = jobs.shift()) {
      try {
        const latest = c.chat.split('לקוח: ').pop() || 'מה קורה';
        const prompt = await buildPrompt(db, 'eval@g.us', null, latest, true, c.chat, { ctx: CTX, day: 56 }, c.task);
        const { text, model, refused } = await runModel(db, prompt, { chatId: 'eval@g.us', shape: c.shape });
        const r = toReply(text, maxParts(model, 'eval@g.us', { shape: c.shape, text }));
        const own = r.parts.filter((p) => p !== c.fixed);
        const ok = !refused && own.length <= (c.shape === 'one' ? 1 : 3) && (!c.tag || text.includes(c.tag)) && (!c.fixed || r.parts[0] === c.fixed);
        results.push({ no: c.no, shape: c.shape, asked: c.task ? 'הודעה יזומה' : c.chat, parts: r.parts, reaction: r.reaction ?? null, handoff: r.handoff, ok, model });
      } catch (e) {
        results.push({ no: c.no, shape: c.shape, ok: false, problem: e instanceof Error ? e.message.slice(0, 200) : 'error' });
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  results.sort((a, b) => Number(a.no) - Number(b.no));
  const wrong = results.filter((r) => !r.ok).length;
  await db.from('bot_settings').upsert({ key, value: { state: 'done', at: new Date().toISOString(), wrong, results } });
  return { total: results.length, wrong };
}
