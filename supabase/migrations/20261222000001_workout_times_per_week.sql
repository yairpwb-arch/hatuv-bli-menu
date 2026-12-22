-- A workout done several times a week (set by the admin, 1–7).
-- Its days: workout_day_schedule.weekday (the first one, as before) + extra_weekdays (the rest).
-- One row per workout stays, so app versions from before this keep working (they see the first day).
-- 7 times a week: every day, set by itself.
-- Admins can set a trainee's days too.
-- Safe to run more than once.

ALTER TABLE public.workout_plan_days
  ADD COLUMN IF NOT EXISTS times_per_week SMALLINT NOT NULL DEFAULT 1 CHECK (times_per_week BETWEEN 1 AND 7),
  ADD COLUMN IF NOT EXISTS paused_extra_weekdays SMALLINT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.workout_day_schedule
  ADD COLUMN IF NOT EXISTS extra_weekdays SMALLINT[] NOT NULL DEFAULT '{}';

-- Admins manage a trainee's workout days (read was already allowed).
DROP POLICY IF EXISTS "Admins manage workout schedule" ON public.workout_day_schedule;
CREATE POLICY "Admins manage workout schedule"
  ON public.workout_day_schedule FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- times_per_week changed: 7 → every day; fewer → drop the days beyond it (the first ones stay).
CREATE OR REPLACE FUNCTION public.workout_times_per_week_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owner uuid;
BEGIN
  IF NEW.times_per_week IS NOT DISTINCT FROM OLD.times_per_week THEN
    RETURN NEW;
  END IF;
  SELECT p.user_id INTO owner FROM public.workout_plans p WHERE p.id = NEW.plan_id;
  IF owner IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.times_per_week = 7 AND NEW.is_active THEN
    INSERT INTO public.workout_day_schedule (user_id, plan_day_id, weekday, extra_weekdays)
    VALUES (owner, NEW.id, 0, '{1,2,3,4,5,6}')
    ON CONFLICT (user_id, plan_day_id)
    DO UPDATE SET weekday = 0, extra_weekdays = '{1,2,3,4,5,6}';
  ELSE
    UPDATE public.workout_day_schedule
       SET extra_weekdays = COALESCE(extra_weekdays[1:GREATEST(NEW.times_per_week - 1, 0)], '{}')
     WHERE plan_day_id = NEW.id AND cardinality(extra_weekdays) > NEW.times_per_week - 1;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS workout_times_per_week_changed ON public.workout_plan_days;
CREATE TRIGGER workout_times_per_week_changed
  AFTER UPDATE OF times_per_week ON public.workout_plan_days
  FOR EACH ROW EXECUTE FUNCTION public.workout_times_per_week_changed();

-- On/off switch: keep all of the days aside, not only the first.
CREATE OR REPLACE FUNCTION public.workout_day_active_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_active IS NOT DISTINCT FROM OLD.is_active THEN
    RETURN NEW;
  END IF;
  IF NOT NEW.is_active THEN
    SELECT s.weekday, s.extra_weekdays INTO NEW.paused_weekday, NEW.paused_extra_weekdays
      FROM public.workout_day_schedule s WHERE s.plan_day_id = NEW.id LIMIT 1;
    NEW.paused_extra_weekdays := COALESCE(NEW.paused_extra_weekdays, '{}');
    DELETE FROM public.workout_day_schedule WHERE plan_day_id = NEW.id;
  ELSIF NEW.paused_weekday IS NOT NULL THEN
    INSERT INTO public.workout_day_schedule (user_id, plan_day_id, weekday, extra_weekdays)
    SELECT p.user_id, NEW.id, NEW.paused_weekday, COALESCE(NEW.paused_extra_weekdays, '{}')
    FROM public.workout_plans p
    WHERE p.id = NEW.plan_id AND p.user_id IS NOT NULL
    ON CONFLICT (user_id, plan_day_id) DO NOTHING;
    NEW.paused_weekday := NULL;
    NEW.paused_extra_weekdays := '{}';
  END IF;
  RETURN NEW;
END;
$$;

-- Check: return this.
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
          AND table_name = 'workout_plan_days' AND column_name = 'times_per_week') AS has_times,        -- true
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
          AND table_name = 'workout_day_schedule' AND column_name = 'extra_weekdays') AS has_extra,     -- true
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'workout_times_per_week_changed') AS has_trigger,     -- true
  EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'workout_day_schedule'
          AND policyname = 'Admins manage workout schedule') AS has_admin_policy;                     -- true
