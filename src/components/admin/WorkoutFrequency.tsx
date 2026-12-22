import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { saveWorkoutDays } from '@/hooks/useWeekPlan';
import { daysByWorkout, timesLabel, type ScheduleRow } from '@/lib/workoutSchedule';

// workout_day_schedule / times_per_week aren't in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const WEEKDAYS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/**
 * Admin, one workout of a trainee: how many times a week (1–7), and its days.
 * The coach can pick the days for the trainee; 7 a week = every day, set by itself.
 */
export function WorkoutFrequency({
  userId, planDayId, times, onTimes,
}: {
  userId: string;
  planDayId: string;
  times: number;
  onTimes: (n: number) => void;
}) {
  const [days, setDays] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const { data } = await db.from('workout_day_schedule').select('*').eq('user_id', userId).eq('plan_day_id', planDayId);
    setDays(daysByWorkout((data ?? []) as ScheduleRow[]).get(planDayId) ?? []);
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, planDayId]);

  const setTimes = async (n: number) => {
    if (n === times || busy) return;
    setBusy(true);
    const { error } = await db.from('workout_plan_days').update({ times_per_week: n }).eq('id', planDayId);
    if (error) {
      setBusy(false);
      return toast({ title: 'לא נשמר, נסו שוב', description: error.message, variant: 'destructive' });
    }
    onTimes(n);
    await load(); // 7 = every day, fewer = the extra days dropped (done in the database)
    setBusy(false);
  };

  const toggleDay = async (wd: number) => {
    if (busy || times >= 7) return;
    const next = days.includes(wd)
      ? days.filter((d) => d !== wd)
      : times === 1
      ? [wd]
      : days.length < times
      ? [...days, wd].sort((a, b) => a - b)
      : null;
    if (!next) return toast({ title: `כבר נבחרו ${times} ימים. כדי לבחור יום אחר, בטלו קודם אחד מהם` });
    setBusy(true);
    const ok = await saveWorkoutDays(db, userId, planDayId, next);
    setBusy(false);
    if (!ok) return toast({ title: 'הימים לא נשמרו, נסו שוב', variant: 'destructive' });
    setDays(next);
  };

  const shown = times >= 7 ? ALL_DAYS : days;
  return (
    <div className="space-y-2 px-4 py-2 border-t border-border bg-card/50" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground ml-1">כמה פעמים בשבוע:</span>
        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
          <button
            key={n}
            type="button"
            disabled={busy}
            onClick={() => setTimes(n)}
            aria-pressed={times === n}
            className={cn(
              'h-7 min-w-7 rounded-md px-2 text-xs font-bold transition-colors',
              times === n ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:bg-primary/20',
            )}
          >
            {n}
          </button>
        ))}
        <span className="text-xs font-semibold text-primary mr-1">{timesLabel(times)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted-foreground ml-1">הימים של הלקוח:</span>
        {WEEKDAYS.map((d, wd) => {
          const on = shown.includes(wd);
          return (
            <button
              key={wd}
              type="button"
              disabled={busy || times >= 7}
              onClick={() => toggleDay(wd)}
              aria-pressed={on}
              className={cn(
                'h-7 w-8 rounded-md text-xs font-bold transition-colors disabled:cursor-default',
                on ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:bg-primary/20',
              )}
            >
              {d}
            </button>
          );
        })}
        <span className={cn('text-xs mr-1', shown.length < times ? 'text-destructive font-semibold' : 'text-muted-foreground')}>
          {times >= 7 ? 'כל יום, אוטומטית' : `${shown.length} מתוך ${times}`}
        </span>
      </div>
    </div>
  );
}
