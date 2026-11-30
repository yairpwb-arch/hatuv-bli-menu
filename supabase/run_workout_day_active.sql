-- An on/off switch per workout day in the admin's trainee panel (like the walks).
-- Off: the day disappears from the trainee's app, calendar, reminders and the bot.
-- Its weekday is kept aside (paused_weekday) and comes back when it's turned on again.
-- Safe to run more than once.

ALTER TABLE public.workout_plan_days
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS paused_weekday SMALLINT CHECK (paused_weekday BETWEEN 0 AND 6);

-- Off: keep the trainee's weekday and take it out of the schedule (so nothing reminds
-- about it). On: put it back on that weekday.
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
    NEW.paused_weekday := (SELECT weekday FROM public.workout_day_schedule WHERE plan_day_id = NEW.id LIMIT 1);
    DELETE FROM public.workout_day_schedule WHERE plan_day_id = NEW.id;
  ELSIF NEW.paused_weekday IS NOT NULL THEN
    INSERT INTO public.workout_day_schedule (user_id, plan_day_id, weekday)
    SELECT p.user_id, NEW.id, NEW.paused_weekday
    FROM public.workout_plans p
    WHERE p.id = NEW.plan_id AND p.user_id IS NOT NULL
    ON CONFLICT (user_id, plan_day_id) DO NOTHING;
    NEW.paused_weekday := NULL;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS workout_day_active_changed ON public.workout_plan_days;
CREATE TRIGGER workout_day_active_changed
  BEFORE UPDATE OF is_active ON public.workout_plan_days
  FOR EACH ROW EXECUTE FUNCTION public.workout_day_active_changed();

-- Check: return this.
SELECT
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
          AND table_name = 'workout_plan_days' AND column_name = 'is_active') AS has_column,     -- true
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'workout_day_active_changed') AS has_trigger;  -- true
