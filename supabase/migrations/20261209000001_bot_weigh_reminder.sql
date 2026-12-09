-- Friday 11:30: "היי זכרת להישקל הבוקר?" to one who hasn't put today's weight in the app.
-- A new kind of message the bot starts: 'weigh'. Nothing else changes.
ALTER TABLE public.bot_proactive DROP CONSTRAINT IF EXISTS bot_proactive_kind_check;
ALTER TABLE public.bot_proactive ADD CONSTRAINT bot_proactive_kind_check
  CHECK (kind IN ('checkin', 'after', 'friday', 'shabbat', 'workout_review', 'content', 'referral', 'survey', 'days', 'weigh'));

SELECT pg_get_constraintdef((SELECT oid FROM pg_constraint WHERE conname = 'bot_proactive_kind_check')) LIKE '%weigh%' AS weigh_kind;
