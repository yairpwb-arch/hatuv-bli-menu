-- =============================================================================
-- The 5-day challenge: who signed up and paid (from the leads sheet), and their group.
-- Only ADDS one table. One row per phone number, ever: a second group can't be opened by mistake.
-- Safe to run more than once.
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.challenge_signups (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone         TEXT NOT NULL UNIQUE,                 -- 972…, digits only
  name          TEXT NOT NULL,
  gender        TEXT CHECK (gender IN ('m', 'f')),
  hardest       TEXT,
  paid_on       DATE,
  repeat_paid_on DATE,                                -- paid again later: we're told, once
  -- queued → opening → open | failed;  hold = waits for one of us (reason)
  state         TEXT NOT NULL CHECK (state IN ('queued', 'hold', 'opening', 'open', 'failed')),
  reason        TEXT,
  start_date    DATE,
  chat_id       TEXT,
  invite        TEXT,
  attempted_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.challenge_signups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins manage challenge signups" ON public.challenge_signups;
CREATE POLICY "Admins manage challenge signups" ON public.challenge_signups
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());
