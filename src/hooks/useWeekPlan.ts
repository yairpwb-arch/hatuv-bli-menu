import { withTime } from '@/lib/timedExercise';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, format, startOfWeek } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import type { WorkoutPlanDay, WorkoutPlanExercise } from '@/hooks/useWorkoutPlan';
import { useActivityUnlocks } from '@/hooks/useActivityUnlocks';
import { deleteWorkoutSession, unmarkActivity } from '@/lib/activityMarks';
import { CALENDAR_CHANGED } from '@/lib/localReminders';
import { expandSchedule, rowFor, type ScheduleRow } from '@/lib/workoutSchedule';

// These tables aren't all in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export interface WalkEntry {
  id: string;
  walk_number: 1 | 2;
  week_start: number;
  day_of_week: number | null;
  is_active: boolean;
}

export type ActivitySource = 'manual' | 'late' | 'health' | 'watch';

/** The current Sunday–Saturday week as yyyy-MM-dd strings. */
export function currentWeekDates(today = new Date()): string[] {
  const start = startOfWeek(today, { weekStartsOn: 0 });
  return Array.from({ length: 7 }, (_, i) => format(addDays(start, i), 'yyyy-MM-dd'));
}

/** Schedules, this week's logs and every plan day's exercises — what the "this week" view needs. */
export function useWeekPlan(userId: string | undefined, currentWeek: number, planDays: WorkoutPlanDay[]) {
  const queryClient = useQueryClient();
  const week = currentWeekDates();
  const { unlocked, isLoading: unlocksLoading } = useActivityUnlocks(userId);

  const schedule = useQuery({
    queryKey: ['workout-day-schedule', userId],
    enabled: !!userId,
    queryFn: async () => {
      // All columns: extra_weekdays may not exist yet on an older database.
      const { data } = await db.from('workout_day_schedule').select('*').eq('user_id', userId);
      // One entry per workout per day (a workout can be done several times a week).
      return expandSchedule((data ?? []) as ScheduleRow[]).map((r) => ({ plan_day_id: r.plan_day_id, weekday: r.weekday }));
    },
  });

  const walks = useQuery({
    queryKey: ['walking-schedule', userId, currentWeek, [...unlocked].sort().join()],
    enabled: !!userId && !unlocksLoading,
    queryFn: async () => {
      const { data: existing } = await db.from('user_walking_schedule').select('*').eq('user_id', userId).order('walk_number');
      let list = (existing || []) as WalkEntry[];

      // A walk opens with its stage (week 1, week 4), or earlier if its video was watched.
      // (The server adds them every night too: public.ensure_walks.)
      const open = (n: number, weekStart: number) => currentWeek >= weekStart || unlocked.has(`walk_${n}`);
      for (const [number, weekStart] of [[1, 1], [2, 4]] as const) {
        if (!open(number, weekStart) || list.find((w) => w.walk_number === number)) continue;
        const { data } = await db.from('user_walking_schedule').insert({ user_id: userId, walk_number: number, week_start: weekStart }).select().single();
        if (data) list = [...list, data as WalkEntry];
      }
      // One with a day already chosen stays; one without waits for its stage.
      return {
        active: list
          .filter((w) => w.is_active && (w.day_of_week !== null || open(w.walk_number, w.walk_number === 1 ? 1 : 4)))
          .sort((a, b) => a.walk_number - b.walk_number),
        removed: list.filter((w) => !w.is_active),
      };
    },
  });

  const logs = useQuery({
    queryKey: ['activity-week', userId, week[0]],
    enabled: !!userId,
    queryFn: async () => {
      const { data } = await supabase
        .from('activity_log')
        .select('activity_type, completed_at')
        .eq('user_id', userId!)
        .gte('completed_at', week[0])
        .lte('completed_at', week[6]);
      return (data ?? []) as { activity_type: string; completed_at: string }[];
    },
  });

  const dayIds = planDays.map((d) => d.id);
  const exercises = useQuery({
    queryKey: ['plan-exercises-all', dayIds.join(',')],
    enabled: dayIds.length > 0,
    queryFn: async () => {
      const { data } = await db
        .from('workout_plan_exercises')
        .select('*, exercises(*)')
        .in('plan_day_id', dayIds)
        .order('sort_order', { ascending: true });
      const byDay: Record<string, WorkoutPlanExercise[]> = {};
      for (const pe of ((data ?? []) as WorkoutPlanExercise[]).map(withTime)) (byDay[pe.plan_day_id] ??= []).push(pe);
      return byDay;
    },
  });

  /** Marks a walk (or workout) done for a date. `late` = ticked after the day passed. */
  const markActivity = async (type: 'walk' | 'workout', date: string, source: ActivitySource) => {
    if (!userId) return false;
    const row = { user_id: userId, activity_type: type, completed_at: date };
    const { error } = await db.from('activity_log').insert({ ...row, source });
    if (error && error.code !== '23505') {
      console.error('[week] mark failed:', error.message);
      return false;
    }
    await queryClient.invalidateQueries({ queryKey: ['activity-week', userId] });
    return true;
  };

  /** Everything that shows a mark: this week's ticks, finished workouts (dots, cards, weekly summary). */
  const refreshMarks = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['activity-week', userId] }),
      queryClient.invalidateQueries({ queryKey: ['workout-sessions', userId] }),
    ]);

  /** Undoes a walk/workout tick for a day. */
  const unmark = async (type: 'walk' | 'workout', date: string) => {
    if (!userId) return false;
    const ok = await unmarkActivity(userId, type, date);
    await refreshMarks();
    return ok;
  };

  /** Undoes a finished workout, sets included. */
  const unmarkWorkoutSession = async (sessionId: string, date: string) => {
    if (!userId) return false;
    const ok = await deleteWorkoutSession(userId, sessionId, date);
    await refreshMarks();
    return ok;
  };

  /** Takes a walk out of the plan, or puts it back (its day is kept). */
  const setWalkActive = async (id: string, active: boolean) => {
    const { error } = await db.from('user_walking_schedule').update({ is_active: active }).eq('id', id);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['walking-schedule', userId] }),
      queryClient.invalidateQueries({ queryKey: ['walk-days', userId] }),
    ]);
    window.dispatchEvent(new Event(CALENDAR_CHANGED));
    return !error;
  };

  /** Saves the days of every workout (all of them; none = no days) and walk (null = no day) at once. False: some of them weren't saved. */
  const saveDays = async (workoutDays: Map<string, number[]>, walkDays: Map<string, number | null>): Promise<boolean> => {
    if (!userId) return false;
    const saved = await Promise.all([
      ...Array.from(workoutDays.entries()).map(([planDayId, days]) => saveWorkoutDays(db, userId, planDayId, days)),
      ...Array.from(walkDays.entries()).map(([id, day]) => db.from('user_walking_schedule').update({ day_of_week: day }).eq('id', id).then(({ error }: { error: unknown }) => !error)),
    ]);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workout-day-schedule', userId] }),
      queryClient.invalidateQueries({ queryKey: ['walking-schedule', userId] }),
      queryClient.invalidateQueries({ queryKey: ['unified-workout-days', userId] }),
      queryClient.invalidateQueries({ queryKey: ['today-workout', userId] }),
      queryClient.invalidateQueries({ queryKey: ['walk-days', userId] }),
    ]);
    window.dispatchEvent(new Event(CALENDAR_CHANGED));
    return saved.every(Boolean);
  };

  return {
    week,
    schedule: schedule.data ?? [],
    walks: walks.data?.active ?? [],
    removedWalks: walks.data?.removed ?? [],
    setWalkActive,
    logs: logs.data ?? [],
    exercisesByDay: exercises.data ?? {},
    isLoading: schedule.isLoading || walks.isLoading || unlocksLoading || logs.isLoading || (dayIds.length > 0 && exercises.isLoading),
    markActivity,
    unmark,
    unmarkWorkoutSession,
    refreshMarks,
    saveDays,
  };
}

/** Saves one workout's days (several when it's done several times a week; none = no day). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function saveWorkoutDays(db: any, userId: string, planDayId: string, days: number[]): Promise<boolean> {
  const row = rowFor(days);
  if (!row) {
    const { error } = await db.from('workout_day_schedule').delete().eq('user_id', userId).eq('plan_day_id', planDayId);
    return !error;
  }
  const base = { user_id: userId, plan_day_id: planDayId, weekday: row.weekday };
  let { error } = await db.from('workout_day_schedule').upsert({ ...base, extra_weekdays: row.extra_weekdays }, { onConflict: 'user_id,plan_day_id' });
  // An older database without extra_weekdays: the first day at least.
  if (error && /extra_weekdays/.test(error.message ?? '')) ({ error } = await db.from('workout_day_schedule').upsert(base, { onConflict: 'user_id,plan_day_id' }));
  if (error) console.error('[week] save workout days failed:', error.message);
  return !error;
}
