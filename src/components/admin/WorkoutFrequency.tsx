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
    <div className="space-y-3 border-t border-border bg-card/50 px-3 py-3">
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-muted-foreground">כמה פעמים בשבוע</span>
          <span className="font-semibold text-primary">{timesLabel(times)}</span>
        </div>
        <div className="grid grid-cols-7 gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <button
              key={n}
              type="button"
              disabled={busy}
              onClick={() => setTimes(n)}
              aria-pressed={times === n}
              aria-label={timesLabel(n)}
              className={cn(
                'h-10 min-w-0 rounded-md text-sm font-bold transition-colors',
                times === n ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:bg-primary/20',
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="text-muted-foreground">הימים של הלקוח</span>
          <span className={shown.length < times ? 'font-semibold text-destructive' : 'text-muted-foreground'}>
            {times >= 7 ? 'כל יום, אוטומטית' : `נבחרו ${shown.length} מתוך ${times}`}
          </span>
        </div>
        <div className="grid grid-cols-7 gap-1">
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
                  'h-10 min-w-0 rounded-md text-sm font-bold transition-colors disabled:cursor-default',
                  on ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:bg-primary/20',
                )}
              >
                {d}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
