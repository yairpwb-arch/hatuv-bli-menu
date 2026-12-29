-- =============================================================================
-- Challenge bot (5-day coaching, Imri): only ADDS. Nothing existing changes meaning.
--  * whatsapp_groups.kind: 'coaching' (every existing row) or 'challenge'.
--    A challenge group is never linked to a client (user_id stays NULL).
--  * challenge_participants: one row per challenge group.
--  * challenge_schedule: every scheduled message, claimed before it is sent.
--  * a cron job that ticks the challenge every 5 minutes (it does nothing
--    until a participant is switched on).
-- Safe to run more than once.
-- =============================================================================

-- ── 1. The kind of a group ───────────────────────────────────────────────────
ALTER TABLE public.whatsapp_groups
  ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'coaching';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_groups_kind_check') THEN
    ALTER TABLE public.whatsapp_groups
      ADD CONSTRAINT whatsapp_groups_kind_check CHECK (kind IN ('coaching', 'challenge'));
  END IF;
  -- A challenge group is never a client's group: protects old app versions too.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_groups_challenge_no_client') THEN
    ALTER TABLE public.whatsapp_groups
      ADD CONSTRAINT whatsapp_groups_challenge_no_client CHECK (kind <> 'challenge' OR user_id IS NULL);
  END IF;
END $$;

-- ── 2. Participants ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.challenge_participants (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  chat_id          TEXT NOT NULL UNIQUE REFERENCES public.whatsapp_groups(chat_id) ON DELETE CASCADE,
  first_name       TEXT NOT NULL,
  full_name        TEXT,
  gender           TEXT CHECK (gender IN ('m', 'f')),          -- NULL = unknown: wording for both
  phone            TEXT NOT NULL,                              -- digits only; who in the group is "the client"
  hardest          TEXT,                                       -- from the form: what is hardest for him
  start_weight     NUMERIC,
  end_weight       NUMERIC,
  start_date       DATE NOT NULL,                              -- the first Sunday of the 5 days
  group_opened_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'finished', 'stopped')),
  paused_at        TIMESTAMPTZ,                                -- set = no scheduled messages
  paused_reason    TEXT,
  is_test          BOOLEAN NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── 3. The schedule (one row per message; claimed before sending) ───────────
CREATE TABLE IF NOT EXISTS public.challenge_schedule (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id   UUID NOT NULL REFERENCES public.challenge_participants(id) ON DELETE CASCADE,
  kind             TEXT NOT NULL,        -- opening | day1_tasks | weigh_first | noon | eve | weigh_final | weigh_chase | finish_check
  day              INT NOT NULL DEFAULT 0,
  due_at           TIMESTAMPTZ NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending'
                     CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'skipped', 'expired')),
  wa_message_id    TEXT,                 -- the evening message: the noon reminder quotes it
  detail           TEXT,
  sent_at          TIMESTAMPTZ,
  UNIQUE (participant_id, kind, day)
);
CREATE INDEX IF NOT EXISTS challenge_schedule_due_idx ON public.challenge_schedule (status, due_at);

-- ── 4. Admins only ───────────────────────────────────────────────────────────
ALTER TABLE public.challenge_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_schedule ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage challenge participants" ON public.challenge_participants;
CREATE POLICY "Admins manage challenge participants" ON public.challenge_participants
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "Admins manage challenge schedule" ON public.challenge_schedule;
CREATE POLICY "Admins manage challenge schedule" ON public.challenge_schedule
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ── 5. The tick (every 5 minutes; harmless when there is no active participant) ─
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bot-challenge') THEN
    PERFORM cron.schedule('bot-challenge', '*/5 * * * *', $cron$SELECT public.trigger_bot_job('challenge')$cron$);
  END IF;
END $$;

-- ── 6. The challenge's own settings (alerts to both of us; our own model) ───
INSERT INTO public.bot_settings (key, value)
VALUES
  ('challenge_alert_phones', '["972506565742", "972586678676"]'::jsonb),
  ('challenge_summary_phone', '"972586678676"'::jsonb),
  ('challenge_model', '"claude-sonnet-5-5"'::jsonb)
ON CONFLICT (key) DO NOTHING;
