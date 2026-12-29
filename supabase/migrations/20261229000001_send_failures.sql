-- WhatsApp messages that didn't go out, and the alert about them in our app.
-- Only adds: a table, a trigger that copies a failed community message into it, a setting
-- (who gets the alert) and a cron job every 5 minutes. Safe to run more than once.
-- Run BEFORE uploading the functions.

CREATE TABLE IF NOT EXISTS public.bot_send_failures (
  id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  source      TEXT NOT NULL,               -- 'bot' | 'community' | 'challenge'
  chat_id     TEXT NOT NULL,
  status      INT NOT NULL DEFAULT 0,      -- Green API's HTTP code (0 = no answer)
  error       TEXT,
  text        TEXT,                        -- what didn't go out, so we can send it by hand
  alerted_at  TIMESTAMPTZ                  -- when we were told (NULL = not yet)
);
CREATE INDEX IF NOT EXISTS bot_send_failures_waiting ON public.bot_send_failures (created_at) WHERE alerted_at IS NULL;
ALTER TABLE public.bot_send_failures ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins read send failures" ON public.bot_send_failures;
CREATE POLICY "Admins read send failures" ON public.bot_send_failures FOR SELECT USING (public.is_admin());

-- A community message marked 'failed' (community-send itself doesn't change): one row per group that failed.
CREATE OR REPLACE FUNCTION public.community_message_failed()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.bot_send_failures (source, chat_id, status, error, text)
  SELECT 'community', COALESCE(g.chat_id, k.key),
         CASE WHEN NEW.results -> k.key ->> 'status' ~ '^\d{1,3}$' THEN (NEW.results -> k.key ->> 'status')::int ELSE 0 END,
         COALESCE(NEW.results -> k.key ->> 'error', NEW.error), left(NEW.message, 2000)
  FROM unnest(NEW.group_keys) AS k(key)
  LEFT JOIN public.community_groups g ON g.key = k.key
  WHERE COALESCE(NEW.results -> k.key ->> 'ok', 'false') <> 'true';
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE LOG '[send-failures] community trigger: %', SQLERRM; -- never stops the community's own update
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.community_message_failed() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS community_message_failed ON public.community_scheduled_messages;
CREATE TRIGGER community_message_failed
  AFTER UPDATE OF status ON public.community_scheduled_messages
  FOR EACH ROW WHEN (NEW.status = 'failed' AND OLD.status IS DISTINCT FROM 'failed')
  EXECUTE FUNCTION public.community_message_failed();

-- Who is told: both admins, and Luzon's own account (the one on his phone).
INSERT INTO public.bot_settings (key, value) VALUES
  ('failure_alert_users', '["f4cb73d0-305d-4ea4-a7a5-4259849be50c", "9571fbfb-9191-4519-af0f-5a2fd9a4dc6c", "9e0e9233-accd-4b19-8e20-ab0f07919010"]'::jsonb)
ON CONFLICT (key) DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-failures') THEN
    PERFORM cron.schedule('send-failures', '*/5 * * * *', $cron$SELECT public.trigger_push_notification('send_failures')$cron$);
  END IF;
END $$;

SELECT to_regclass('public.bot_send_failures') IS NOT NULL AS has_table,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'community_message_failed') AS has_trigger,
  EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-failures') AS has_cron;
