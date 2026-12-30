import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { BottomSheet, SheetActions } from '@/components/ds';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { WorkoutPlanDay } from '@/hooks/useWorkoutPlan';
import type { WalkEntry } from '@/hooks/useWeekPlan';
import { useAuth } from '@/hooks/useAuth';
import { fetchPlacements, placementFor, savePlacements, type Placement } from '@/hooks/usePlacements';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { WEEKDAY_SHORT } from './WeekCards';
import { daysByWorkout, timesLabel, timesPerWeek } from '@/lib/workoutSchedule';

/** The calendar's key for an item's time (useCalendar.ts): a plan workout, or the day's walk. */
const workoutKey = (planDayId: string) => `workout:${planDayId}`;
const WALK_KEY = 'walk';
/** The time a day gets when it has none yet (the trainee can change it right there). */
const BASE_TIME = { workout: '18:00', walk: '19:00' } as const;

function DayPicker({
  label, value, onChange, blocked, time, onTime,
}: {
  label: string;
  value: number | null;
  onChange: (d: number | null) => void;
  /** Days this one can't take (another workout / walk there, or the day next to a workout). */
  blocked: Set<number>;
  time: string;
  onTime: (t: string) => void;
}) {
  const todayWd = new Date().getDay();
  return (
    <div className="space-y-2">
      <p className="text-body font-semibold">{label}</p>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {WEEKDAY_SHORT.map((d, wd) => {
          const off = blocked.has(wd) && value !== wd;
          return (
            <button
              key={wd}
              type="button"
              role="radio"
              aria-checked={value === wd}
              aria-disabled={off}
              disabled={off}
              onClick={() => onChange(value === wd ? null : wd)}
              className={cn(
                'h-11 flex-1 rounded-button text-label font-semibold transition-colors',
                value === wd
                  ? 'bg-primary text-primary-foreground'
                  : off
                  ? 'bg-card-inner text-muted-foreground opacity-30'
                  : wd === todayWd
                  ? 'border border-primary/50 bg-primary-tint text-primary-soft'
                  : 'bg-card-inner text-muted-foreground',
              )}
            >
              {d}
            </button>
          );
        })}
      </div>
      {/* A day chosen: its time, right there */}
      {value !== null && (
        <div className="flex items-center gap-3 rounded-inner bg-card-inner px-3 py-2">
          <span className="shrink-0 text-label text-muted-foreground">שעה ביום {WEEKDAY_SHORT[value]}</span>
          <Input
            type="time"
            value={time}
            onChange={(e) => onTime(e.target.value)}
            dir="ltr"
            aria-label={`שעה: ${label}`}
            className="h-11 flex-1 text-center text-body font-semibold tabular-nums"
          />
        </div>
      )}
    </div>
  );
}

/** A workout done several times a week: pick that many days, each with its own time. */
function MultiDayPicker({
  label, times, value, onChange, blocked, timeOf, onTime,
}: {
  label: string;
  /** How many days to pick (7 = every day, set by itself). */
  times: number;
  value: number[];
  onChange: (days: number[]) => void;
  blocked: Set<number>;
  timeOf: (wd: number) => string;
  onTime: (wd: number, t: string) => void;
}) {
  const todayWd = new Date().getDay();
  const everyDay = times >= 7;
  const full = value.length >= times;
  const missing = times - value.length;
  const toggle = (wd: number) => {
    if (everyDay) return;
    if (value.includes(wd)) return onChange(value.filter((d) => d !== wd));
    if (times === 1) return onChange([wd]); // one day: tapping another moves it
    if (!full) onChange([...value, wd].sort((a, b) => a - b));
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-body font-semibold">{label}</p>
        {times > 1 && (
          <span className="shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-label font-bold text-primary-foreground">
            {timesLabel(times)}
          </span>
        )}
      </div>
      {times > 1 && !everyDay && (
        <p className={cn('text-label font-semibold', full ? 'text-success' : 'text-primary')}>
          {full ? `נבחרו ${times} ימים ✓` : `בחרו ${times} ימים · נבחרו ${value.length} מתוך ${times}${missing ? `, חסרים ${missing}` : ''}`}
        </p>
      )}
      {everyDay && <p className="text-label font-semibold text-primary">האימון הזה כל יום. כל הימים נבחרו אוטומטית.</p>}
      <div className="flex gap-1" role="group" aria-label={label}>
        {WEEKDAY_SHORT.map((d, wd) => {
          const on = value.includes(wd);
          const off = !on && (everyDay || blocked.has(wd) || (times > 1 && full));
          return (
            <button
              key={wd}
              type="button"
              aria-pressed={on}
              aria-disabled={off}
              disabled={off}
              onClick={() => toggle(wd)}
              className={cn(
                'h-11 flex-1 rounded-button text-label font-semibold transition-colors',
                on
                  ? 'bg-primary text-primary-foreground'
                  : off
                  ? 'bg-card-inner text-muted-foreground opacity-30'
                  : wd === todayWd
                  ? 'border border-primary/50 bg-primary-tint text-primary-soft'
                  : 'bg-card-inner text-muted-foreground',
              )}
            >
              {d}
            </button>
          );
        })}
      </div>
      {/* Each chosen day: its time, right there */}
      {value.map((wd) => (
        <div key={wd} className="flex items-center gap-3 rounded-inner bg-card-inner px-3 py-2">
          <span className="shrink-0 text-label text-muted-foreground">שעה ביום {WEEKDAY_SHORT[wd]}</span>
          <Input
            type="time"
            value={timeOf(wd)}
            onChange={(e) => onTime(wd, e.target.value)}
            dir="ltr"
            aria-label={`שעה: ${label}, יום ${WEEKDAY_SHORT[wd]}`}
            className="h-11 flex-1 text-center text-body font-semibold tabular-nums"
          />
        </div>
      ))}
    </div>
  );
}

/**
 * One editor for both the workout days and the walk days, and their times.
 * Rules: workouts on days next to each other are fine. Two workouts on one day only when one
 * of them is done several times a week. A workout done N times a week gets N days. One walk a day.
 */
export function EditDaysDialog({
  open, onOpenChange, planDays, schedule, walks, onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  planDays: WorkoutPlanDay[];
  schedule: { plan_day_id: string; weekday: number }[];
  walks: WalkEntry[];
  onSave: (workoutDays: Map<string, number[]>, walkDays: Map<string, number | null>) => Promise<boolean>;
}) {
  const { user } = useAuth();
  const [workoutDraft, setWorkoutDraft] = useState(new Map<string, number[]>());
  const [walkDraft, setWalkDraft] = useState(new Map<string, number | null>());
  const [placements, setPlacements] = useState<Placement[]>([]);
  /** Times the trainee set here, by "<item key>|<weekday>". */
  const [times, setTimes] = useState(new Map<string, string>());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const byWorkout = daysByWorkout(schedule);
    // Every day (7 a week) is set by itself.
    setWorkoutDraft(new Map(planDays.map((d) => [d.id, timesPerWeek(d) >= 7 ? [0, 1, 2, 3, 4, 5, 6] : (byWorkout.get(d.id) ?? []).slice(0, timesPerWeek(d))])));
    setWalkDraft(new Map(walks.map((w) => [w.id, w.day_of_week])));
    setTimes(new Map());
    if (user) fetchPlacements(user.id).then(({ list }) => setPlacements(list));
  }, [open, planDays, schedule, walks, user]);

  // The time shown for an item on a weekday: set here, else its fixed time from the calendar,
  // else the base time (saved with the day, so the first time days are set they get times too).
  const today = format(new Date(), 'yyyy-MM-dd');
  const fixedTime = (key: string, wd: number) => {
    const p = placementFor(placements, key, today, wd);
    return p?.scope === 'weekday' ? p.start_time : null;
  };
  const baseOf = (key: string) => (key === WALK_KEY ? BASE_TIME.walk : BASE_TIME.workout);
  const timeOf = (key: string, wd: number | null) => {
    if (wd === null) return '';
    return times.get(`${key}|${wd}`) ?? fixedTime(key, wd) ?? baseOf(key);
  };
  const setTime = (key: string, wd: number | null, t: string) => {
    if (wd === null) return;
    setTimes((m) => new Map(m).set(`${key}|${wd}`, t));
  };

  // Two workouts on one day only when one of them is done several times a week.
  const timesOf = new Map(planDays.map((d) => [d.id, timesPerWeek(d)]));
  const workoutBlocked = (id: string) => {
    const s = new Set<number>();
    if ((timesOf.get(id) ?? 1) > 1) return s;
    workoutDraft.forEach((days, other) => {
      if (other === id || (timesOf.get(other) ?? 1) > 1) return;
      days.forEach((d) => s.add(d));
    });
    return s;
  };
  const walkBlocked = (id: string) => {
    const s = new Set<number>();
    walkDraft.forEach((v, other) => {
      if (other !== id && v !== null) s.add(v);
    });
    return s;
  };

  // Days saved before these rules may break them: saving waits until they're fixed.
  const walkDays = [...walkDraft.values()].filter((v): v is number => v !== null);
  const singles = [...workoutDraft.entries()].filter(([id]) => (timesOf.get(id) ?? 1) === 1).flatMap(([, days]) => days);
  const workoutClash = new Set(singles).size !== singles.length;
  // Workouts that still need days (shown, saving is still allowed).
  const short = planDays.filter((d) => (workoutDraft.get(d.id)?.length ?? 0) < timesPerWeek(d));
  const walkClash = new Set(walkDays).size !== walkDays.length;

  const save = async () => {
    setSaving(true);
    if (!(await onSave(workoutDraft, walkDraft))) {
      setSaving(false);
      return toast.error('הימים לא נשמרו, נסו שוב');
    }
    // The times set here, for each item on its chosen day.
    const items: Placement[] = [];
    const add = (key: string, wd: number | null, minutes: number) => {
      if (wd === null) return;
      // Set here; or no fixed time yet on that day: the base time.
      const t = times.get(`${key}|${wd}`) || (fixedTime(key, wd) ? null : baseOf(key));
      if (t) items.push({ item_key: key, scope: 'weekday', day: null, weekday: wd, start_time: t, duration_min: minutes });
    };
    workoutDraft.forEach((days, id) => days.forEach((wd) => add(workoutKey(id), wd, 60)));
    walkDraft.forEach((wd) => add(WALK_KEY, wd, 30));
    const ok = !user || !items.length || (await savePlacements(user.id, items));
    setSaving(false);
    if (!ok) return toast.error('הימים נשמרו, אבל השעות לא. נסו שוב');
    onOpenChange(false);
    toast.success(items.length ? 'הימים והשעות עודכנו' : 'הימים עודכנו');
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="עריכת ימים"
      description={
        <>
          באיזה יום בשבוע כל אימון וכל הליכה, ובאיזו שעה. לחיצה נוספת מבטלת.
          {' '}אימון שמסומן כמה פעמים בשבוע צריך כמה ימים. הליכה אחת ביום.
        </>
      }
    >
      <div className="space-y-4">

        <section className="space-y-4">
          <h3 className="text-label font-semibold text-muted-foreground">אימונים</h3>
          {planDays.map((d) => (
            <MultiDayPicker
              key={d.id}
              label={d.name}
              times={timesPerWeek(d)}
              value={workoutDraft.get(d.id) ?? []}
              onChange={(days) => setWorkoutDraft((m) => new Map(m).set(d.id, days))}
              blocked={workoutBlocked(d.id)}
              timeOf={(wd) => timeOf(workoutKey(d.id), wd)}
              onTime={(wd, t) => setTime(workoutKey(d.id), wd, t)}
            />
          ))}
        </section>

        {walks.length > 0 && (
          <section className="space-y-4 border-t border-border pt-4">
            <h3 className="text-label font-semibold text-muted-foreground">הליכות</h3>
            {walks.map((w) => {
              const wd = walkDraft.get(w.id) ?? null;
              return (
                <DayPicker
                  key={w.id}
                  label={w.walk_number === 1 ? 'הליכה ראשונה' : 'הליכה שנייה'}
                  value={wd}
                  onChange={(v) => setWalkDraft((m) => new Map(m).set(w.id, v))}
                  blocked={walkBlocked(w.id)}
                  time={timeOf(WALK_KEY, wd)}
                  onTime={(t) => setTime(WALK_KEY, wd, t)}
                />
              );
            })}
          </section>
        )}

        {short.length > 0 && (
          <p className="rounded-inner border border-primary/40 bg-primary-tint px-3 py-2 text-label font-semibold text-primary-soft">
            עוד לא נבחרו כל הימים: {short.map((d) => `${d.name} (${workoutDraft.get(d.id)?.length ?? 0} מתוך ${timesPerWeek(d)})`).join(', ')}
          </p>
        )}

        {(workoutClash || walkClash) && (
          <p className="text-label text-destructive">
            {workoutClash ? 'יש שני אימונים באותו יום. ' : ''}
            {walkClash ? 'יש שתי הליכות באותו יום. ' : ''}
            צריך להזיז לפני השמירה.
          </p>
        )}

        <div className="pt-2">
          <SheetActions>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>ביטול</Button>
            <Button onClick={save} disabled={saving || workoutClash || walkClash}>{saving ? 'שומר...' : 'שמירה'}</Button>
          </SheetActions>
        </div>
      </div>
    </BottomSheet>
  );
}
