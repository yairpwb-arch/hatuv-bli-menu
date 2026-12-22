import { useEffect, useMemo, useState } from 'react';
import { addDays, format, startOfWeek } from 'date-fns';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Dumbbell, Footprints } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { placementFor, type Placement } from '@/hooks/usePlacements';
import { cn } from '@/lib/utils';
import { kindInfo, tallyType } from '@/lib/activityKinds';
import { daysByWorkout, expandSchedule, timesPerWeek, type ScheduleRow } from '@/lib/workoutSchedule';

// These tables aren't all in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

const DAY_NAMES = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');

type Kind = 'plan' | 'walk' | 'own' | 'act';
interface Item {
  key: string;
  kind: Kind;
  title: string;
  time: string | null;
  done: boolean;
  workout: boolean;
  /** What was actually done (minutes, km), when the trainee logged it. */
  detail?: string;
  /** Something the trainee changed themselves (a time, a day, a moved item). */
  changed?: string;
}

interface Act {
  id: string; kind: string; custom_name: string | null; day: string; started_at: string | null;
  duration_min: number | null; distance_m: number | null; session_id: string | null;
}
const actDetail = (a: Act) =>
  [a.duration_min ? `${a.duration_min} דק'` : null, a.distance_m ? `${(a.distance_m / 1000).toFixed(1)} ק״מ` : null].filter(Boolean).join(' · ') || undefined;

interface Data {
  planned: { plan_day_id: string; weekday: number; workout_plan_days: { name: string } | null }[];
  walks: { walk_number: number; day_of_week: number | null }[];
  events: {
    id: string; type: string; title: string; starts_at: string; repeat_rule: string | null;
    repeat_days: number[] | null; repeat_until: string | null; excluded_days: string[] | null; done_at: string | null;
    parent_id: string | null; original_day: string | null; my_workout_id: string | null;
  }[];
  placements: (Placement & { updated_at?: string | null })[];
  /** When each plan workout's / walk's day was last set by the trainee. */
  setAt: Map<string, string>;
  acts: Act[];
  done: Set<string>;
}

/**
 * The trainee's week as they set it: on which days (and at what time) they put
 * each plan workout and walk, plus what they added to the calendar themselves.
 * Read-only, a week at a time. Orange = the plan, green = walks, blue = their own.
 */
export function TraineeWeekSchedule({ userId, planDays }: { userId: string; planDays: { id: string; name: string; is_active?: boolean; times_per_week?: number }[] }) {
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<Data | null>(null);

  const days = useMemo(() => {
    const start = addDays(startOfWeek(new Date(), { weekStartsOn: 0 }), offset * 7);
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
  }, [offset]);
  const from = dayKey(days[0]);
  const to = dayKey(days[6]);

  useEffect(() => {
    let gone = false;
    (async () => {
      const startIso = new Date(`${from}T00:00:00`).toISOString();
      const endIso = addDays(new Date(`${to}T00:00:00`), 1).toISOString();
      const [sched, walks, events, placed, log, sessions, acts] = await Promise.all([
        db.from('workout_day_schedule').select('*, workout_plan_days(name)').eq('user_id', userId),
        db.from('user_walking_schedule').select('walk_number, day_of_week, created_at').eq('user_id', userId).eq('is_active', true),
        // Moved / done copies of a repeating item (parent_id set) too: they show where they really are.
        db.from('calendar_events').select('*').eq('user_id', userId).in('type', ['walk', 'workout']).lt('starts_at', endIso),
        db.from('calendar_placements').select('item_key, scope, day, weekday, start_time, duration_min, valid_from, updated_at').eq('user_id', userId)
          .then((r: { data: (Placement & { updated_at?: string | null })[] | null }) => ({ list: (r.data ?? []).map((p) => ({ ...p, start_time: String(p.start_time).slice(0, 5) })) })),
        db.from('activity_log').select('activity_type, completed_at').eq('user_id', userId).gte('completed_at', from).lte('completed_at', to),
        db.from('workout_session_logs').select('completed_at, plan_day_id').eq('user_id', userId).gte('completed_at', startIso).lt('completed_at', endIso),
        // What the trainee did by their own choice (a run, a workout they built, a GPS walk…).
        db.from('activities').select('id, kind, custom_name, day, started_at, duration_min, distance_m, session_id').eq('user_id', userId).eq('status', 'done').gte('day', from).lte('day', to),
      ]);
      if (gone) return;
      const done = new Set<string>(((log.data ?? []) as { activity_type: string; completed_at: string }[]).map((l) => `${l.activity_type}:${l.completed_at}`));
      for (const s of (sessions.data ?? []) as { completed_at: string; plan_day_id: string | null }[]) {
        done.add(`workout:${dayKey(new Date(s.completed_at))}`);
        // Which workout was done, so two workouts on one day are each marked by their own.
        if (s.plan_day_id) done.add(`plan:${s.plan_day_id}:${dayKey(new Date(s.completed_at))}`);
      }
      setData({
        // One per workout per day (a workout can be done several times a week).
        planned: expandSchedule((sched.data ?? []) as (ScheduleRow & { created_at: string; workout_plan_days: { name: string } | null })[]),
        walks: walks.data ?? [],
        events: events.data ?? [],
        placements: placed.list,
        setAt: new Map<string, string>([
          ...((sched.data ?? []) as { plan_day_id: string; created_at: string }[]).map((x) => [`workout:${x.plan_day_id}`, x.created_at] as [string, string]),
          ...((walks.data ?? []) as { walk_number: number; created_at: string; day_of_week: number | null }[]).filter((w) => w.day_of_week !== null).map((w) => [`walk:${w.walk_number}`, w.created_at] as [string, string]),
        ]),
        acts: ((acts.data ?? []) as Act[]).filter((a) => !a.session_id),
        done,
      });
    })();
    return () => {
      gone = true;
    };
  }, [userId, from, to]);

  const week = useMemo(() => {
    if (!data) return null;
    return days.map((d) => {
      const key = dayKey(d);
      const wd = d.getDay();
      const placed = (itemKey: string) => placementFor(data.placements, itemKey, key, wd) as (Placement & { updated_at?: string | null }) | null;
      const timeOf = (itemKey: string) => placed(itemKey)?.start_time ?? null;
      const short = (iso: string) => format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso), 'd/M');
      // Changed by the trainee: a time for this date only, or a new weekly time / day set lately (2 weeks).
      const recent = (iso?: string | null) => !!iso && Date.now() - new Date(iso).getTime() < 14 * 86400_000;
      const changeOf = (itemKey: string, dayKeyOf: string) => {
        const p = placed(itemKey);
        if (p?.scope === 'date') return `שינה שעה רק לתאריך הזה${p.updated_at ? ` (${short(p.updated_at)})` : ''}`;
        if (p && recent(p.updated_at ?? p.valid_from)) return `שינה שעה קבועה ב-${short(p.updated_at ?? p.valid_from!)}`;
        const set = data.setAt.get(dayKeyOf);
        if (recent(set)) return `קבע את היום ב-${short(set!)}`;
        return undefined;
      };
      const items: Item[] = [];
      const dayActs = data.acts.filter((a) => a.day === key);
      const usedActs = new Set<string>();
      const plannedToday = data.planned.filter((x) => x.weekday === wd);
      for (const p of plannedToday) {
        items.push({
          key: `plan:${p.plan_day_id}`, kind: 'plan', workout: true,
          title: p.workout_plan_days?.name || 'אימון מהתוכנית',
          // Its own finished workout; a workout ticked for the day counts only when it's the day's only one.
          time: timeOf(`workout:${p.plan_day_id}`),
          done: data.done.has(`plan:${p.plan_day_id}:${key}`) || (plannedToday.length === 1 && data.done.has(`workout:${key}`)),
          changed: changeOf(`workout:${p.plan_day_id}`, `workout:${p.plan_day_id}`),
        });
      }
      for (const w of data.walks.filter((x) => x.day_of_week === wd)) {
        items.push({
          key: `walk:${w.walk_number}`, kind: 'walk', workout: false,
          title: `הליכה ${w.walk_number === 1 ? 'ראשונה' : 'שנייה'}`,
          time: timeOf('walk'), done: data.done.has(`walk:${key}`),
          changed: changeOf('walk', `walk:${w.walk_number}`),
        });
        // A walk the trainee logged that day (GPS / by hand): its minutes and km on the plan walk.
        const a = dayActs.find((x) => tallyType(x.kind) === 'walk' && !usedActs.has(x.id));
        if (a) {
          usedActs.add(a.id);
          const it = items[items.length - 1];
          it.done = true;
          it.detail = actDetail(a);
        }
      }
      for (const e of data.events) {
        const first = new Date(e.starts_at);
        const firstDay = dayKey(first);
        const on = e.parent_id
          ? firstDay === key
          : e.repeat_rule
          ? key >= firstDay && (!e.repeat_until || key <= e.repeat_until) && !(e.excluded_days ?? []).includes(key) &&
            (e.repeat_rule === 'daily' || (e.repeat_days ?? []).includes(wd))
          : firstDay === key;
        if (!on) continue;
        const ownDone = (!e.repeat_rule || !!e.parent_id) && !!e.done_at;
        // Done as an activity that day (e.g. their saved workout, a GPS walk): one row, marked done.
        const a = ownDone ? undefined : dayActs.find((x) => !usedActs.has(x.id) && tallyType(x.kind) === (e.type === 'walk' ? 'walk' : 'workout'));
        if (a) usedActs.add(a.id);
        items.push({
          key: `own:${e.id}`, kind: 'own', workout: e.type === 'workout',
          title: e.title, time: format(first, 'HH:mm'), done: ownDone || !!a,
          detail: a ? actDetail(a) : undefined,
          changed: e.parent_id && e.original_day && e.original_day !== key
            ? `הזיז מיום ${DAY_NAMES[new Date(`${e.original_day}T12:00:00`).getDay()]} (${short(e.original_day)})`
            : undefined,
        });
      }
      // Everything else the trainee did by choice: a run, a class, a workout they built…
      for (const a of dayActs.filter((x) => !usedActs.has(x.id))) {
        items.push({
          key: `act:${a.id}`, kind: 'act', workout: tallyType(a.kind) === 'workout',
          title: a.custom_name || kindInfo(a.kind).label,
          time: a.started_at ? format(new Date(a.started_at), 'HH:mm') : null,
          done: true, detail: actDetail(a),
        });
      }
      items.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
      return { date: d, key, items };
    });
  }, [data, days]);

  const today = dayKey(new Date());
  // A workout done several times a week needs that many days.
  const daysOf = daysByWorkout(data?.planned ?? []);
  const unplaced = [
    ...planDays
      .filter((d) => d.is_active !== false && (daysOf.get(d.id)?.length ?? 0) < timesPerWeek(d))
      .map((d) => (timesPerWeek(d) > 1 ? `${d.name} (${daysOf.get(d.id)?.length ?? 0} מתוך ${timesPerWeek(d)} ימים)` : d.name)),
    // Active walks without a day yet.
    ...(data?.walks ?? [])
      .filter((w) => w.day_of_week === null)
      .sort((a, b) => a.walk_number - b.walk_number)
      .map((w) => `הליכה ${w.walk_number === 1 ? 'ראשונה' : 'שנייה'}`),
  ];
  const workoutsCount = week?.reduce((n, d) => n + d.items.filter((i) => i.workout).length, 0) ?? 0;
  const walksCount = week?.reduce((n, d) => n + d.items.filter((i) => !i.workout).length, 0) ?? 0;
  const changesCount = week?.reduce((n, d) => n + d.items.filter((i) => i.changed).length, 0) ?? 0;

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2.5 px-3 py-3 text-right"
        aria-expanded={open}
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/10">
          <CalendarDays className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">הלו״ז השבועי של המתאמן</p>
          <p className="truncate text-xs text-muted-foreground">
            {data ? `אימונים, הליכות ומה שעשה בעצמו · השבוע: ${workoutsCount} אימונים, ${walksCount} הליכות${changesCount ? ` · ${changesCount} שינויים שלו` : ''}` : 'טוען…'}
          </p>
        </div>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="space-y-2 border-t border-border p-3">
          {/* Week navigation (RTL: the right arrow goes back) */}
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setOffset((o) => o - 1)} className="rounded-lg p-1.5 hover:bg-muted" aria-label="שבוע קודם">
              <ChevronRight className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setOffset(0)} className="text-xs font-medium">
              {format(days[0], 'd/M')}–{format(days[6], 'd/M')}
              {offset === 0 ? ' · השבוע' : <span className="text-primary"> · חזרה להשבוע</span>}
            </button>
            <button type="button" onClick={() => setOffset((o) => o + 1)} className="rounded-lg p-1.5 hover:bg-muted" aria-label="שבוע הבא">
              <ChevronLeft className="h-4 w-4" />
            </button>
          </div>

          {!week ? (
            <p className="py-4 text-center text-xs text-muted-foreground">טוען…</p>
          ) : (
            week.map((d) => (
              <div
                key={d.key}
                className={cn('flex gap-3 rounded-xl px-2.5 py-2', d.key === today ? 'bg-primary/5 ring-1 ring-primary/30' : 'bg-muted/40')}
              >
                <div className="w-12 shrink-0 pt-0.5 text-center">
                  <p className={cn('text-xs font-semibold', d.key === today && 'text-primary')}>{DAY_NAMES[d.date.getDay()]}</p>
                  <p className="text-[11px] text-muted-foreground">{format(d.date, 'd/M')}</p>
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  {d.items.length === 0 ? (
                    <p className="pt-1 text-xs text-muted-foreground">מנוחה</p>
                  ) : (
                    d.items.map((it) => {
                      const Icon = it.workout ? Dumbbell : Footprints;
                      return (
                        <div
                          key={it.key}
                          className={cn(
                            'flex items-center gap-2 rounded-lg border px-2 py-1.5',
                            it.kind === 'plan' && 'border-primary/30 bg-primary/5',
                            it.kind === 'walk' && 'border-success/30 bg-success/5',
                            it.kind === 'own' && 'border-sky-500/30 bg-sky-500/5',
                            it.kind === 'act' && 'border-violet-500/30 bg-violet-500/5',
                            it.changed && 'ring-1 ring-amber-500/50',
                          )}
                        >
                          <Icon
                            className={cn(
                              'h-3.5 w-3.5 shrink-0',
                              it.kind === 'plan' && 'text-primary',
                              it.kind === 'walk' && 'text-success',
                              it.kind === 'own' && 'text-sky-600',
                              it.kind === 'act' && 'text-violet-600',
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium">
                              {it.title}
                              {it.kind === 'own' && <span className="font-normal text-muted-foreground"> · הוסיף בעצמו</span>}
                              {it.kind === 'act' && <span className="font-normal text-muted-foreground"> · עשה בעצמו</span>}
                              {it.detail && <span className="font-normal text-muted-foreground"> · {it.detail}</span>}
                            </p>
                            {it.changed && <p className="truncate text-[11px] font-medium text-amber-600">✎ {it.changed}</p>}
                          </div>
                          {it.time && <span className="shrink-0 text-[11px] text-muted-foreground" dir="ltr">{it.time}</span>}
                          {it.done && <Check className="h-3.5 w-3.5 shrink-0 text-success" aria-label="בוצע" />}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            ))
          )}

          {data && unplaced.length > 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
              עוד לא שובצו ליום: {unplaced.join(', ')}
            </p>
          )}
          <p className="text-[11px] text-muted-foreground">
            כתום: מהתוכנית · ירוק: הליכות · כחול: הוסיף ליומן · סגול: עשה בעצמו · ✎ צהוב: שינה בעצמו (שעה, יום או הזזה). שעה מופיעה רק כשהמתאמן קבע אותה. ✓ = בוצע.
          </p>
        </div>
      )}
    </div>
  );
}
