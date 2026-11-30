-- The admin's trainee panel shows the trainee's week (which days they put each
-- plan workout on). Admins could read the walks and the placements, but not
-- workout_day_schedule. Read only; trainees still manage only their own rows.
-- Safe to run more than once.

DROP POLICY IF EXISTS "Admins read workout schedule" ON public.workout_day_schedule;
CREATE POLICY "Admins read workout schedule"
  ON public.workout_day_schedule FOR SELECT
  USING (public.has_role(auth.uid(), 'admin'));

-- Check: return this.
SELECT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'workout_day_schedule'
               AND policyname = 'Admins read workout schedule') AS admin_policy;  -- true
