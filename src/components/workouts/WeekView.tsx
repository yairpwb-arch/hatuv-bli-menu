import React, { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { he } from 'date-fns/locale';
import { CalendarDays, Check, ChevronLeft, Dumbbell, Footprints, Link2, Pencil } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { BottomSheet, EmptyState, PrimaryButton, SecondaryButton, SectionHeader, SheetActions } from '@/components/ds';
import type { ActivityRow } from '@/hooks/useActivities';
import { CalEvent, SeriesScope, useCalendar } from '@/hooks/useCalendar';
import { fetchPlacements, placementFor, savePlacement, savePlacements } from '@/hooks/usePlacements';
import { kindInfo } from '@/lib/activityKinds';
import { CALENDAR_CHANGED } from '@/lib/localReminders';
import { TimeScope, TimeSheet } from './TimeSheet';
import { WalkEntry, useWeekPlan } from '@/hooks/useWeekPlan';
import type { WorkoutPlanDay, WorkoutPlanExercise } from '@/hooks/useWorkoutPlan';
import type { WatchWorkout } from '@/lib/watchWorkouts';
import { selectionHaptic, successHaptic } from '@/lib/native';
import { toast } from 'sonner';
import { showUndo } from '@/lib/undoToast';
import {
  canUndo, countSessionSets, deleteManualWalks, sessionExercises, logManualWalk, logManualWorkout, manualSessionIds, markedAt, readManualWalk,
} from '@/lib/activityMarks';
import { ManualDone, ManualDoneSheet } from './ManualDoneSheet';
import { DoneDetails, DoneSheet } from './DoneSheet';
import { cn } from '@/lib/utils';
import { EditDaysDialog } from './EditDaysDialog';
import { daysByWorkout, timesPerWeek } from '@/lib/workoutSchedule';
import { SessionSummaryDialog } from './SessionSummaryDialog';
import { queueWorkoutAfterWalk, takeReadyWorkout } from '@/lib/walkThenWorkout';
import { DayStatus, OwnPlanCard, WEEKDAY_SHORT, WalkCard, WorkoutCard } from './WeekCards';
import { PendingDay, StageDayPrompt } from './StageDayPrompt';

interface Session {
  id: string;
  completed_at: string;
  plan_day_id: string;
  duration_minutes?: number | null;
  difficulty?: string | null;
}

const localDay = (iso: string) => format(new Date(iso), 'yyyy-MM-dd');

export function WeekView({
  userId, currentWeek, planDays, sessions, watchWorkouts, onStart, onChanged, activityDays, onAddActivity, onStartWalk,
  activities, onOpenActivity, canRemoveWalks, onRunMyWorkout, onBuildWorkout,
}: {
  userId: string;
  currentWeek: number;
  planDays: WorkoutPlanDay[];
  sessions: Session[];
  watchWorkouts: WatchWorkout[];
  /** withWalk: this week's walk is joined to the workout and gets marked done with it. */
  onStart: (day: WorkoutPlanDay, exercises: WorkoutPlanExercise[], opts?: { withWalk?: boolean }) => void;
  /** A mark was added or undone — the page refreshes its weekly summary. */
  onChanged?: () => void;
  /** Days (yyyy-MM-dd) with an activity outside the plan — a dot in the week strip. */
  activityDays?: Set<string>;
  onAddActivity?: (day: string) => void;
  onStartWalk?: (day: string) => void;
  /** Everything the trainee logged themselves: each shows on its own day. */
  activities?: ActivityRow[];
  onOpenActivity?: (a: ActivityRow) => void;
  /** From weeks 7–8 a walk can leave the plan: steps are what counts by then. */
  canRemoveWalks?: boolean;
  /** A planned workout from "האימונים שלי": run it in the workout player. */
  onRunMyWorkout?: (myWorkoutId: string, name: string) => void;
  /** A planned workout with no saved exercises: build one (or pick a saved one) and run it. */
  onBuildWorkout?: (day: string) => void;
}) {
  const plan = useWeekPlan(userId, currentWeek, planDays);
  const today = format(new Date(), 'yyyy-MM-dd');
  const [selected, setSelected] = useState(today);
  // This week's times, the ones the calendar shows.
  const [weekFrom, weekTo] = useMemo(() => [new Date(`${plan.week[0]}T12:00:00`), new Date(`${plan.week[6]}T12:00:00`)], [plan.week[0]]); // eslint-disable-line react-hooks/exhaustive-deps
  const cal = useCalendar(userId, weekFrom, weekTo);
  const eventsRef = useRef(cal.events);
  eventsRef.current = cal.events;
  // Something added or moved elsewhere (the activity sheet, the calendar): show it here too.
  const { reload: reloadCal } = cal;
  useEffect(() => {
    const onChange = () => void reloadCal();
    window.addEventListener(CALENDAR_CHANGED, onChange);
    return () => window.removeEventListener(CALENDAR_CHANGED, onChange);
  }, [reloadCal]);
  const [timeFor, setTimeFor] = useState<CalEvent | null>(null);
  const [removeWalk, setRemoveWalk] = useState<WalkEntry | null>(null);
  const [plannedOpen, setPlannedOpen] = useState<CalEvent | null>(null);
  const [cancelStep, setCancelStep] = useState<'scope' | 'confirm' | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [summaryId, setSummaryId] = useState<string | null>(null);
  // The "done" sheet: what's shown, and how to undo it.
  const [done, setDone] = useState<{ details: DoneDetails; undo: () => Promise<boolean> } | null>(null);
  // The "I did it without the app" sheet: which workout (or the walk) and which day.
  const [manual, setManual] = useState<{ kind: 'workout' | 'walk'; day: string; planDayId?: string } | null>(null);

  const saveManual = async (v: ManualDone) => {
    if (!manual) return;
    const { kind, day, planDayId } = manual;
    let ok: boolean;
    let undoIt: () => Promise<boolean>;
    if (kind === 'workout' && planDayId) {
      const sessionId = await logManualWorkout(userId, planDayId, day, v.durationMin, v.difficulty);
      ok = !!sessionId && (await plan.markActivity('workout', day, 'manual'));
      if (sessionId) await plan.refreshMarks();
      undoIt = () => (sessionId ? plan.unmarkWorkoutSession(sessionId, day) : plan.unmark('workout', day));
    } else {
      ok = await plan.markActivity('walk', day, day === today ? 'manual' : 'late');
      if (ok) await logManualWalk(userId, day, v);
      undoIt = async () => {
        await deleteManualWalks(userId, day);
        return plan.unmark('walk', day);
      };
    }
    setManual(null);
    if (!ok) {
      toast.error('לא הצלחנו לשמור, נסו שוב');
      return;
    }
    successHaptic();
    onChanged?.();
    showUndo('סומן כבוצע', async () => afterUndo(await undoIt()));
  };

  const afterUndo = (ok: boolean) => {
    if (ok) {
      onChanged?.();
      toast('הסימון בוטל');
    } else {
      toast.error('לא הצלחנו לבטל, נסו שוב');
    }
  };

  const openWalkDone = async (day: string) => {
    // A walk saved in the app (with the map, or logged by hand): its own full details.
    const saved = (activities ?? []).find((a) => a.status === 'done' && a.day === day && (a.kind === 'walk' || a.kind === 'hike'));
    if (saved && onOpenActivity) return onOpenActivity(saved);
    const watch = watchWorkouts.find((w) => w.kind === 'walk' && localDay(w.started_at) === day);
    const typed = await readManualWalk(userId, day);
    setDone({
      details: {
        kind: 'walk',
        day,
        markedAt: await markedAt(userId, 'walk', day),
        durationMin: watch?.duration_min ?? typed?.durationMin ?? null,
        distanceKm: typed?.distanceKm ?? null,
        canUndo: canUndo(day),
      },
      undo: async () => {
        await deleteManualWalks(userId, day);
        return plan.unmark('walk', day);
      },
    });
  };

  const openWorkoutDone = async (dayId: string, day: string) => {
    const session = sessionFor(dayId, day);
    const watch = watchWorkouts.find((w) => w.kind === 'strength' && localDay(w.started_at) === day);
    setDone({
      details: {
        kind: 'workout',
        day,
        markedAt: session?.completed_at ?? (await markedAt(userId, 'workout', day)),
        durationMin: session?.duration_minutes ?? watch?.duration_min ?? null,
        sets: session ? await countSessionSets(session.id) : 0,
        exercises: session ? await sessionExercises(session.id) : [],
        difficulty: session?.difficulty ?? null,
        manual: session ? (await manualSessionIds(userId, [session.id])).has(session.id) : false,
        canUndo: canUndo(day),
      },
      undo: () => (session ? plan.unmarkWorkoutSession(session.id, day) : plan.unmark('workout', day)),
    });
  };

  // A workout can be done several times a week: it has that many days.
  const daysOf = daysByWorkout(plan.schedule);
  const daysOn = (wd: number) => planDays.filter((d) => daysOf.get(d.id)?.includes(wd));
  const walksOn = (wd: number) => plan.walks.filter((w) => w.day_of_week === wd);
  const unscheduled = planDays.filter((d) => (daysOf.get(d.id)?.length ?? 0) < timesPerWeek(d));

  // A walk or workout with no weekday yet (just opened by a video, or open from the
  // start): ask for one, walks first, so it's in the calendar and gets its reminder.
  const pendingWalk = plan.walks.find((w) => w.day_of_week === null);
  const pendingWorkout = unscheduled[0];
  const pendingDay: PendingDay | null = plan.isLoading
    ? null
    : pendingWalk
    ? {
        kind: 'walk',
        id: pendingWalk.id,
        name: pendingWalk.walk_number === 1 ? 'הליכה ראשונה' : 'הליכה שנייה',
        taken: plan.walks.flatMap((w) => (w.day_of_week === null ? [] : [w.day_of_week])),
      }
    : pendingWorkout
    ? {
        kind: 'workout',
        id: pendingWorkout.id,
        name: pendingWorkout.name,
        // Not twice on one day; two workouts on a day only when one is done several times a week.
        taken: [
          ...(daysOf.get(pendingWorkout.id) ?? []),
          ...(timesPerWeek(pendingWorkout) > 1
            ? []
            : planDays.filter((d) => d.id !== pendingWorkout.id && timesPerWeek(d) === 1).flatMap((d) => daysOf.get(d.id) ?? [])),
        ],
        progress: { have: daysOf.get(pendingWorkout.id)?.length ?? 0, total: timesPerWeek(pendingWorkout) },
      }
    : null;
  const nothingOpenYet = !plan.isLoading && planDays.length === 0 && plan.walks.length === 0 && plan.removedWalks.length === 0;

  const eventFor = (itemKey: string) => cal.events.find((e) => e.itemKey === itemKey && (e.day ?? format(e.start, 'yyyy-MM-dd')) === selected);
  const timeOf = (e?: CalEvent) => (e ? format(e.start, 'HH:mm') : undefined);

  const saveTime = async (time: string, scope: TimeScope) => {
    const ev = timeFor;
    if (!ev?.itemKey) return;
    const ok = await savePlacement(userId, {
      item_key: ev.itemKey,
      scope,
      day: scope === 'date' ? selected : null,
      weekday: scope === 'weekday' ? selWd : null,
      start_time: time,
      duration_min: ev.end ? Math.round((ev.end.getTime() - ev.start.getTime()) / 60_000) : null,
    });
    setTimeFor(null);
    if (!ok) return void toast.error('לא נשמר, נסו שוב');
    successHaptic();
    await cal.reload();
    window.dispatchEvent(new Event(CALENDAR_CHANGED));
  };

  // Logged by the trainee on this day. A plan workout already has its own card.
  // Walks and workouts the trainee put in the calendar themselves (once or on fixed days).
  const navigate = useNavigate();
  const plannedOn = (date: string) =>
    cal.events
      .filter((e) => e.source === 'custom' && (e.type === 'walk' || e.type === 'workout') && format(e.start, 'yyyy-MM-dd') === date)
      .sort((a, b) => a.start.getTime() - b.start.getTime());

  const selActivities = (activities ?? []).filter(
    (a) => a.status === 'done' && a.day === selected && !sessions.some((s) => s.id === a.session_id && s.plan_day_id),
  );

  const sessionFor = (dayId: string, date: string) => sessions.find((s) => s.plan_day_id === dayId && localDay(s.completed_at) === date);
  const loggedAs = (type: 'walk' | 'workout', date: string) => plan.logs.some((l) => l.activity_type === type && l.completed_at === date);

  // Which of this week's walks is joined to the workout (chosen in a sheet; kept for the week).
  const targetKey = `walk-link-target:${userId}`;
  const [linkTarget, setLinkTargetState] = useState<string | null>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(targetKey) ?? 'null') as { week: string; date: string } | null;
      return v && v.week === plan.week[0] ? v.date : null;
    } catch { return null; }
  });
  const setLinkTarget = (date: string | null) => {
    setLinkTargetState(date);
    try {
      if (date) localStorage.setItem(targetKey, JSON.stringify({ week: plan.week[0], date }));
      else localStorage.removeItem(targetKey);
    } catch { /* private mode */ }
  };

  // A walk done on another day of the week (e.g. joined to a workout) counts as the
  // week's walk: it covers the walk that was joined (else the earliest one still open).
  const walkCover = useMemo(() => {
    const planned = plan.week.filter((d) => walksOn(new Date(`${d}T12:00:00`).getDay()).length > 0);
    const walkLogs = plan.logs.filter((l) => l.activity_type === 'walk').map((l) => l.completed_at);
    const extra = walkLogs.filter((d) => !planned.includes(d)).sort();
    let open = planned.filter((d) => !walkLogs.includes(d)).sort();
    if (linkTarget && open.includes(linkTarget)) open = [linkTarget, ...open.filter((d) => d !== linkTarget)];
    const map = new Map<string, string>();
    open.forEach((d, i) => { if (extra[i]) map.set(d, extra[i]); });
    return map;
  }, [plan.week, plan.logs, plan.walks, linkTarget]); // eslint-disable-line react-hooks/exhaustive-deps
  const walkDone = (date: string) => loggedAs('walk', date) || walkCover.has(date);
  // Planned walks this week still waiting (not done, not covered by another day's walk).
  const openWalks = plan.week.filter((d) => walksOn(new Date(`${d}T12:00:00`).getDay()).length > 0 && !walkDone(d));

  // "Join the walk to the workout": chosen on the workout card, kept (next weeks too) until unticked.
  const linkKey = `walk-link:${userId}`;
  const [walkLinked, setWalkLinked] = useState(() => {
    try { return localStorage.getItem(linkKey) === '1'; } catch { return false; }
  });
  const setLinked = (on: boolean) => {
    setWalkLinked(on);
    try {
      if (on) localStorage.setItem(linkKey, '1');
      else localStorage.removeItem(linkKey);
    } catch { /* private mode */ }
  };
  // Offered while a walk of this week is still open and none was done today.
  const canLinkWalk = openWalks.length > 0 && !loggedAs('walk', today);
  // The walk that's joined: today's own when it's still open (always), else the one chosen this week.
  const todaysWalkOpen = openWalks.includes(today);
  const joinedWalk = todaysWalkOpen ? today : linkTarget && openWalks.includes(linkTarget) ? linkTarget : null;
  // Joined today: one card (walk, then the workout) and one start button.
  const joinedToday = canLinkWalk && walkLinked && !!joinedWalk;
  const [pickWalk, setPickWalk] = useState(false);
  const toggleWalkLink = () => {
    selectionHaptic();
    if (walkLinked && joinedWalk) {
      setLinked(false);
      setLinkTarget(null);
      return;
    }
    // Today's walk is still open: that's the one, no question.
    if (todaysWalkOpen) {
      setLinked(true);
      setLinkTarget(today);
      return;
    }
    // Otherwise: which of the week's walks?
    if (openWalks.length === 1) {
      setLinked(true);
      setLinkTarget(openWalks[0]);
      return;
    }
    setPickWalk(true);
  };
  const walkDayLabel = (d: string) =>
    `${d === today ? 'היום' : `יום ${WEEKDAY_SHORT[new Date(`${d}T12:00:00`).getDay()]}`} · ${format(new Date(`${d}T12:00:00`), 'd/M')}`;

  // Back from the joined walk (saved): its workout starts by itself, once.
  const exercisesReady = !!plan.exercisesByDay && Object.keys(plan.exercisesByDay).length > 0;
  useEffect(() => {
    if (!exercisesReady) return;
    const dayId = takeReadyWorkout();
    if (!dayId) return;
    const d = planDays.find((x) => x.id === dayId);
    const ex = plan.exercisesByDay[dayId] ?? [];
    if (d && ex.length > 0) onStart(d, ex);
  }, [exercisesReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const statusOf = (date: string, done: boolean): DayStatus =>
    done ? 'done' : date === today ? 'today' : date < today ? 'missed' : 'planned';

  /** Workout done that day: its own session, or a workout marked from the watch. */
  const workoutDone = (dayId: string, date: string, onlyWorkoutThatDay: boolean) =>
    !!sessionFor(dayId, date) || (onlyWorkoutThatDay && loggedAs('workout', date));

  const dayInfo = (date: string, wd: number) => {
    const ws = daysOn(wd);
    const wk = walksOn(wd);
    const allDone =
      ws.length + wk.length > 0 &&
      ws.every((d) => workoutDone(d.id, date, ws.length === 1)) &&
      (wk.length === 0 || walkDone(date));
    const own = plannedOn(date);
    return {
      hasWorkout: ws.length > 0 || own.some((e) => e.type === 'workout'),
      hasWalk: wk.length > 0 || own.some((e) => e.type === 'walk'),
      // Dots: orange for each program workout / walk, green for what the trainee added.
      planCount: ws.length + wk.length,
      ownCount: own.length,
      allDone,
    };
  };

  const selWd = new Date(`${selected}T12:00:00`).getDay();
  const selWorkouts = daysOn(selWd);
  const selWalks = walksOn(selWd);
  const selPlanned = plannedOn(selected);
  // An activity logged that day that is one of the trainee's planned items (a GPS walk,
  // a run of their saved workout…): the planned card shows it done, and it isn't listed twice.
  const fulfilled = new Map<string, ActivityRow>();
  const usedActs = new Set<string>();
  for (const e of selPlanned) {
    if (e.done) continue;
    const a = selActivities.find((x) => {
      if (usedActs.has(x.id)) return false;
      const isWalk = x.kind === 'walk' || x.kind === 'hike';
      if (e.type === 'walk') return isWalk;
      return !isWalk && ((x.custom_name ?? kindInfo(x.kind).label) === e.title || x.note === e.title || (!!e.myWorkoutId && !!kindInfo(x.kind).strength));
    });
    if (a) {
      usedActs.add(a.id);
      fulfilled.set(e.key, a);
    }
  }

  /** "ביצעתי" on a planned item of the trainee's, with an undo. */
  const markOwnDone = async (e: CalEvent) => {
    const ok = await cal.markDone(e);
    if (!ok) return void toast.error('לא הצלחנו לסמן, נסו שוב');
    successHaptic();
    onChanged?.();
    const day = format(e.start, 'yyyy-MM-dd');
    showUndo('סומן כבוצע', async () => {
      // A repeating one became its own (done) copy for that day.
      const doneOne = eventsRef.current.find(
        (x) => x.source === 'custom' && x.done && x.type === e.type && x.title === e.title && format(x.start, 'yyyy-MM-dd') === day,
      );
      afterUndo(doneOne ? await cal.unmarkDone(doneOne) : false);
    });
  };
  const watchWalk = watchWorkouts.find((w) => w.kind === 'walk' && localDay(w.started_at) === selected);

  // ── The day's cards, in one list ordered by time (earliest on top) ──
  const NO_TIME = Number.MAX_SAFE_INTEGER;
  const dayItems: { at: number; key: string; el: React.ReactNode }[] = [
    ...selWorkouts.map((d) => {
      const session = sessionFor(d.id, selected);
      const done = workoutDone(d.id, selected, selWorkouts.length === 1);
      const ev = eventFor(`workout:${d.id}`);
      return {
        at: ev?.start.getTime() ?? NO_TIME,
        key: `w:${d.id}`,
        el: (
          <WorkoutCard
            key={d.id}
            day={d}
            weekday={selWd}
            exercises={plan.exercisesByDay[d.id] ?? []}
            status={statusOf(selected, done)}
            doneAt={session?.completed_at ?? (done ? selected : undefined)}
            onStart={() => {
              const ex = plan.exercisesByDay[d.id] ?? [];
              // Joined: the walk first (GPS); when it's saved, this workout starts right after.
              if (selected === today && joinedToday && onStartWalk) {
                queueWorkoutAfterWalk(d.id);
                onStartWalk(today);
                return;
              }
              onStart(d, ex);
            }}
            walkLink={selected === today && canLinkWalk ? {
              on: walkLinked && !!joinedWalk,
              onToggle: toggleWalkLink,
              label: joinedWalk ? (joinedWalk === today ? 'ההליכה של היום מחוברת לאימון' : `ההליכה של ${walkDayLabel(joinedWalk)} מחוברת לאימון`) : undefined,
              onChange: !todaysWalkOpen && openWalks.length > 1 ? () => setPickWalk(true) : undefined,
            } : undefined}
            withWalk={selected === today && joinedToday}
            onManual={canUndo(selected) ? () => setManual({ kind: 'workout', day: selected, planDayId: d.id }) : undefined}
            onViewSummary={session ? () => setSummaryId(session.id) : undefined}
            onDoneTap={() => openWorkoutDone(d.id, selected)}
            time={timeOf(ev)}
            onTime={() => setTimeFor(ev ?? null)}
          />
        ),
      };
    }),
    // Joined to today's workout: the walk lives inside the workout card.
    ...selWalks.filter(() => !(selected === today && joinedToday && selWorkouts.length > 0)).map((w) => {
      const ev = eventFor('walk');
      return {
        at: ev?.start.getTime() ?? NO_TIME,
        key: `k:${w.id}`,
        el: (
          <WalkCard
            key={w.id}
            weekday={selWd}
            status={statusOf(selected, walkDone(selected))}
            note={
              !loggedAs('walk', selected) && walkCover.has(selected)
                ? `בוצעה ביום ${WEEKDAY_SHORT[new Date(`${walkCover.get(selected)}T12:00:00`).getDay()]}`
                : !walkDone(selected) && joinedToday && joinedWalk === selected && selected !== today
                ? 'מחוברת לאימון של היום'
                : undefined
            }
            watchWalk={watchWalk}
            onDoneTap={() => openWalkDone(walkCover.get(selected) ?? selected)}
            onManual={canUndo(selected) ? () => setManual({ kind: 'walk', day: selected }) : undefined}
            onStartGps={onStartWalk ? () => onStartWalk(selected) : undefined}
            time={timeOf(ev)}
            onTime={() => setTimeFor(ev ?? null)}
            onRemove={canRemoveWalks ? () => setRemoveWalk(w) : undefined}
            onMark={async (source) => {
              const day = selected;
              const ok = await plan.markActivity('walk', day, source);
              if (ok) {
                successHaptic();
                onChanged?.();
                showUndo(source === 'late' ? 'ההליכה סומנה בדיעבד' : 'ההליכה סומנה כבוצעה', async () => {
                  afterUndo(await plan.unmark('walk', day));
                });
              } else {
                toast.error('לא הצלחנו לסמן, נסו שוב');
              }
              return ok;
            }}
          />
        ),
      };
    }),
    // Planned by the trainee (once or on fixed days): like the program's cards, in green.
    ...selPlanned.map((e) => {
      const minutes = e.end ? Math.round((e.end.getTime() - e.start.getTime()) / 60_000) : 0;
      const act = fulfilled.get(e.key);
      const isWalk = e.type === 'walk';
      const start =
        selected !== today
          ? undefined
          : isWalk
          ? onStartWalk && (() => onStartWalk(selected))
          : e.myWorkoutId && onRunMyWorkout
          ? () => onRunMyWorkout(e.myWorkoutId!, e.title)
          : onBuildWorkout && (() => onBuildWorkout(selected));
      const openSheet = () => {
        setCancelStep(null);
        setPlannedOpen(e);
      };
      return {
        at: e.start.getTime(),
        key: `p:${e.key}`,
        el: (
          <OwnPlanCard
            key={e.key}
            type={isWalk ? 'walk' : 'workout'}
            title={e.title}
            time={format(e.start, 'HH:mm')}
            minutes={minutes || undefined}
            repeat={!!e.repeat}
            status={statusOf(selected, e.done || !!act)}
            onStart={start || undefined}
            onDone={canUndo(selected) ? () => markOwnDone(e) : undefined}
            onDoneTap={act ? () => onOpenActivity?.(act) : openSheet}
            onMore={openSheet}
          />
        ),
      };
    }),
    // Logged by the trainee on this day: tap to edit or delete.
    ...selActivities.filter((a) => !usedActs.has(a.id)).map((a) => {
      const info = kindInfo(a.kind);
      return {
        at: new Date(a.started_at).getTime(),
        key: `a:${a.id}`,
        el: (
          <button
            key={a.id}
            type="button"
            onClick={() => onOpenActivity?.(a)}
            className="flex min-h-[64px] w-full items-center gap-3 rounded-card border border-border bg-card p-3 text-right"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner bg-success/15 text-success">
              <info.Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-semibold">{a.custom_name ?? info.label}</span>
              <span className="block text-label text-muted-foreground">
                <span dir="ltr">{format(new Date(a.started_at), 'HH:mm')}</span>
                {a.duration_min ? ` · ${a.duration_min} דק'` : ''}
                {a.distance_m ? ` · ${(a.distance_m / 1000).toFixed(2)} ק"מ` : ''}
              </span>
            </span>
            <Check className="h-5 w-5 shrink-0 text-success" strokeWidth={2.5} aria-hidden />
          </button>
        ),
      };
    }),
  ].sort((x, y) => x.at - y.at);

  /** Cancels a walk / workout the trainee planned: that day only, or it and every later one. */
  const cancelPlanned = async (e: CalEvent, scope: SeriesScope) => {
    const ok = await cal.deleteEvent(e, scope);
    setPlannedOpen(null);
    setCancelStep(null);
    if (ok) toast(scope === 'following' && e.repeat ? 'בוטל מהיום והלאה' : 'בוטל');
    else toast.error('לא הצלחנו לבטל, נסו שוב');
  };

  return (
    <div className="space-y-card-gap">
      {/* Week strip */}
      <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="ימי השבוע">
        {plan.week.map((date, wd) => {
          const info = dayInfo(date, wd);
          const isSel = date === selected;
          const isToday = date === today;
          return (
            <button
              key={date}
              type="button"
              role="tab"
              aria-selected={isSel}
              aria-label={`${format(new Date(`${date}T12:00:00`), 'EEEE d בMMMM', { locale: he })}${info.hasWorkout ? ', אימון' : ''}${info.hasWalk ? ', הליכה' : ''}${info.allDone ? ', הכל בוצע' : ''}`}
              onClick={() => {
                selectionHaptic();
                setSelected(date);
              }}
              className={cn(
                'relative flex min-h-[64px] flex-col items-center justify-center gap-1 rounded-inner border-2 transition-colors',
                isToday ? 'border-primary' : 'border-transparent',
                isSel ? 'bg-card-inner' : 'bg-transparent',
              )}
            >
              <span className={cn('text-body font-bold', isSel || isToday ? 'text-foreground' : 'text-muted-foreground')}>{WEEKDAY_SHORT[wd]}</span>
              <span className="text-[0.7rem] tabular-nums text-muted-foreground">{format(new Date(`${date}T12:00:00`), 'd')}</span>
              <span className="flex h-2 items-center gap-1" aria-hidden>
                {info.planCount > 0 && <span className="h-1.5 w-1.5 rounded-pill bg-primary" />}
                {info.planCount > 1 && <span className="h-1.5 w-1.5 rounded-pill bg-primary" />}
                {info.ownCount > 0 && <span className="h-1.5 w-1.5 rounded-pill bg-success" />}
                {activityDays?.has(date) && <span className="h-1.5 w-1.5 rounded-pill bg-sky-400" />}
              </span>
              {info.allDone && (
                <Check className="absolute left-1 top-1 h-3.5 w-3.5 text-success" strokeWidth={3} aria-hidden />
              )}
            </button>
          );
        })}
      </div>

      <SectionHeader
        title={selected === today ? 'היום' : format(new Date(`${selected}T12:00:00`), 'EEEE, d בMMMM', { locale: he })}
        action={{ label: 'עריכת ימים', icon: Pencil, onClick: () => setEditOpen(true) }}
      />

      {plan.isLoading ? (
        <div className="space-y-card-gap">
          <Skeleton className="h-48 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
        </div>
      ) : (
        <>
          {dayItems.length === 0 && (
            <EmptyState
              icon={CalendarDays}
              title="אין אימון או הליכה ביום הזה"
              description="יום מנוחה. אפשר לשבץ אימונים והליכות בעריכת הימים"
            />
          )}
          {/* Everything on the day, earliest first */}
          {dayItems.length > 0 && <div className="space-y-card-gap">{dayItems.map((i) => i.el)}</div>}
          {selWorkouts.length + selWalks.length === 0 && (onStartWalk || onAddActivity) && selected <= today && (
            <div className="grid grid-cols-2 gap-3">
              {onStartWalk && <PrimaryButton onClick={() => onStartWalk(selected)}>התחל הליכה</PrimaryButton>}
              {onAddActivity && <SecondaryButton onClick={() => onAddActivity(selected)}>הוסף פעילות</SecondaryButton>}
            </div>
          )}
        </>
      )}

      {!plan.isLoading && plan.removedWalks.length > 0 && (
        <button
          type="button"
          onClick={async () => {
            await plan.setWalkActive(plan.removedWalks[0].id, true);
            onChanged?.();
          }}
          className="min-h-[44px] w-full text-label font-semibold text-primary-soft"
        >
          להחזיר הליכה לתוכנית
        </button>
      )}

      {!plan.isLoading && unscheduled.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-inner bg-card-inner px-4 py-3">
          <p className="text-label text-muted-foreground">
            {unscheduled.length === 1 ? `האימון "${unscheduled[0].name}" עוד לא שובץ ליום` : `${unscheduled.length} אימונים עוד לא שובצו ליום`}
          </p>
          <button type="button" onClick={() => setEditOpen(true)} className="min-h-[44px] shrink-0 text-label font-semibold text-primary-soft">
            שיבוץ
          </button>
        </div>
      )}

      {nothingOpenYet && (
        <p className="rounded-inner bg-card-inner p-4 text-center text-body text-muted-foreground">
          ההליכה הראשונה שלך תיפתח אחרי שתצפו בסרטון של שבוע 1
        </p>
      )}

      <TimeSheet
        open={!!timeFor}
        onOpenChange={(o) => !o && setTimeFor(null)}
        title={timeFor?.source === 'walk' ? 'שעת ההליכה' : `שעת האימון: ${timeFor?.title ?? ''}`}
        time={timeFor ? format(timeFor.start, 'HH:mm') : '18:00'}
        weekday={selWd}
        onSave={saveTime}
      />
      {/* Which of the week's walks goes with today's workout */}
      <BottomSheet open={pickWalk} onOpenChange={setPickWalk} title="איזו הליכה מחברים לאימון?" icon={Link2}>
        <div className="space-y-2 pb-[calc(var(--app-safe-bottom)+16px)]">
          <p className="text-body text-muted-foreground">ההליכה שתבחרו תיעשה היום לפני האימון, ותיספר במקום ההליכה של אותו יום.</p>
          {openWalks.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                selectionHaptic();
                setLinked(true);
                setLinkTarget(d);
                setPickWalk(false);
              }}
              className={cn(
                'flex min-h-[52px] w-full items-center gap-3 rounded-inner border px-3 text-right',
                joinedWalk === d ? 'border-primary bg-primary-tint' : 'border-border bg-card-inner',
              )}
            >
              <Footprints className="h-5 w-5 shrink-0 text-success" strokeWidth={2} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-body font-semibold">הליכה · {walkDayLabel(d)}</span>
                {d < today && <span className="block text-label text-muted-foreground">פוספסה, אפשר להשלים היום</span>}
              </span>
              {joinedWalk === d && <Check className="h-5 w-5 shrink-0 text-primary" strokeWidth={2.5} aria-hidden />}
            </button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet
        open={!!removeWalk}
        onOpenChange={(o) => !o && setRemoveWalk(null)}
        title="להסיר את ההליכה מהתוכנית?"
        description="מעכשיו מה שקובע הוא יעד הצעדים היומי. אפשר להחזיר אותה בכל רגע."
      >
        <SheetActions>
          <Button
            variant="outline"
            onClick={async () => {
              const w = removeWalk;
              setRemoveWalk(null);
              if (!w) return;
              const ok = await plan.setWalkActive(w.id, false);
              onChanged?.();
              if (ok) showUndo('ההליכה הוסרה מהתוכנית', async () => void (await plan.setWalkActive(w.id, true)));
              else toast.error('לא הצלחנו להסיר, נסו שוב');
            }}
          >
            הסרה
          </Button>
          <Button onClick={() => setRemoveWalk(null)}>השארה</Button>
        </SheetActions>
      </BottomSheet>
      {/* A walk / workout the trainee planned: start it, open it in the calendar, or cancel it */}
      <BottomSheet
        open={!!plannedOpen}
        onOpenChange={(o) => {
          if (!o) {
            setPlannedOpen(null);
            setCancelStep(null);
          }
        }}
        title={plannedOpen ? `${plannedOpen.title} · ${format(plannedOpen.start, 'HH:mm')}` : ''}
        description={
          cancelStep === 'scope'
            ? 'זו פעילות קבועה. לבטל רק את זו, או גם את כל הפעמים הבאות?'
            : cancelStep === 'confirm'
            ? `לבטל את ${plannedOpen?.type === 'walk' ? 'ההליכה' : 'האימון'}?`
            : plannedOpen?.repeat
            ? 'פעילות קבועה שהוספת ליומן'
            : 'פעילות שהוספת ליומן'
        }
      >
        {plannedOpen && cancelStep === null && (
          <div className="space-y-3">
            {plannedOpen.type === 'walk' && onStartWalk && selected === today && !plannedOpen.done && (
              <PrimaryButton
                className="w-full"
                onClick={() => {
                  setPlannedOpen(null);
                  onStartWalk(selected);
                }}
              >
                התחל הליכה
              </PrimaryButton>
            )}
            {plannedOpen.done && (
              <SecondaryButton
                className="w-full"
                onClick={async () => {
                  const e = plannedOpen;
                  setPlannedOpen(null);
                  afterUndo(await cal.unmarkDone(e));
                }}
              >
                ביטול הסימון
              </SecondaryButton>
            )}
            <SecondaryButton className="w-full" onClick={() => navigate(`/app/calendar/day/${selected}`)}>
              פתיחה ביומן
            </SecondaryButton>
            <button
              type="button"
              onClick={() => setCancelStep(plannedOpen.repeat ? 'scope' : 'confirm')}
              className="min-h-[44px] w-full text-body font-semibold text-destructive"
            >
              {plannedOpen.type === 'walk' ? 'ביטול ההליכה' : 'ביטול האימון'}
            </button>
          </div>
        )}
        {plannedOpen && cancelStep === 'scope' && (
          <div className="space-y-3">
            <SecondaryButton className="w-full" onClick={() => cancelPlanned(plannedOpen, 'one')}>
              רק את זו
            </SecondaryButton>
            <SecondaryButton className="w-full text-destructive" onClick={() => cancelPlanned(plannedOpen, 'following')}>
              את זו וכל הפעמים הבאות
            </SecondaryButton>
            <button type="button" onClick={() => setCancelStep(null)} className="min-h-[44px] w-full text-body font-semibold text-muted-foreground">
              חזרה
            </button>
          </div>
        )}
        {plannedOpen && cancelStep === 'confirm' && (
          <SheetActions>
            <Button variant="outline" onClick={() => cancelPlanned(plannedOpen, 'one')}>
              ביטול
            </Button>
            <Button onClick={() => setCancelStep(null)}>
              השארה
            </Button>
          </SheetActions>
        )}
      </BottomSheet>
      <StageDayPrompt
        pending={pendingDay}
        onSave={async (p, weekday) => {
          const ok = await plan.saveDays(
            // A workout's day is added to the ones it already has.
            new Map(p.kind === 'workout' ? [[p.id, [...(daysOf.get(p.id) ?? []), weekday]]] : []),
            new Map(p.kind === 'walk' ? [[p.id, weekday]] : []),
          );
          if (!ok) return void toast.error('היום לא נשמר, נסו שוב');
          // Its first day gets the base time, unless that day already has a fixed one.
          if (weekday !== null) {
            const key = p.kind === 'walk' ? 'walk' : `workout:${p.id}`;
            const { list } = await fetchPlacements(userId);
            if (!placementFor(list, key, today, weekday)) {
              await savePlacements(userId, [{
                item_key: key, scope: 'weekday', day: null, weekday,
                start_time: p.kind === 'walk' ? '19:00' : '18:00', duration_min: p.kind === 'walk' ? 30 : 60,
              }]);
            }
          }
          onChanged?.();
          await cal.reload();
        }}
      />
      <EditDaysDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        planDays={planDays}
        schedule={plan.schedule}
        walks={plan.walks}
        onSave={async (workouts, walks) => {
          const ok = await plan.saveDays(workouts, walks);
          await cal.reload();
          return ok;
        }}
      />
      <SessionSummaryDialog sessionId={summaryId} onClose={() => setSummaryId(null)} />
      <ManualDoneSheet
        kind={manual?.kind ?? 'workout'}
        open={!!manual}
        onOpenChange={(o) => !o && setManual(null)}
        onSave={saveManual}
      />
      <DoneSheet
        details={done?.details ?? null}
        onClose={() => setDone(null)}
        onUndo={async () => {
          if (!done) return;
          const ok = await done.undo();
          setDone(null);
          afterUndo(ok);
        }}
      />
    </div>
  );
}
