// WhatsApp messages that didn't go out. Every failed send is a row in bot_send_failures; the
// push-notification function (type 'send_failures', every 5 minutes) tells us in the app.
// Not through WhatsApp: when WhatsApp itself is down, an alert there wouldn't arrive either.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

export interface SendFailure {
  chat_id: string;
  status: number;
  error: string | null;
  source: string;
  text?: string | null;
}

let client: ReturnType<typeof createClient> | null = null;

/** Keeps a failed send. Never throws: a problem here must not stop the bot. */
export async function recordSendFailure(f: SendFailure): Promise<void> {
  try {
    client ??= createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const { error } = await client.from('bot_send_failures').insert({ ...f, error: f.error?.slice(0, 500) ?? null, text: f.text?.slice(0, 2000) ?? null } as never);
    if (error) console.error('[send-failures] save failed', error.message);
  } catch (e) {
    console.error('[send-failures] save failed', e instanceof Error ? e.message : e);
  }
}

/** Why it failed, in our words. */
export function failureReason(status: number, error: string | null): string {
  const e = (error ?? '').toLowerCase();
  if (e.includes('expired')) return 'המנוי של Green API נגמר, צריך לחדש';
  if (status === 466 || e.includes('quota')) return 'נגמרה המכסה ב-Green API';
  if (status === 401 || status === 403 || e.includes('notauthorized') || e.includes('not authorized')) return 'המספר של הבוט מנותק מוואטסאפ';
  if (status === 429) return 'יותר מדי הודעות בזמן קצר';
  if (!status) return 'אין תקשורת עם Green API';
  return `שגיאה ${status} ב-Green API`;
}

/** The push: how many, to whom (up to 3 names) and why. */
export function failureMessage(rows: { name: string; status: number; error: string | null }[]): { title: string; body: string } {
  const names = [...new Set(rows.map((r) => r.name))];
  const to = names.length > 3 ? `${names.slice(0, 3).join(', ')} ועוד ${names.length - 3}` : names.join(', ');
  const last = rows[rows.length - 1];
  return {
    title: rows.length === 1 ? '⚠️ הודעת וואטסאפ לא נשלחה' : `⚠️ ${rows.length} הודעות וואטסאפ לא נשלחו`,
    body: `אל: ${to}. ${failureReason(last.status, last.error)}.`,
  };
}
