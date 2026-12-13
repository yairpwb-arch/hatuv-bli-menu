import { useState } from 'react';
import { format } from 'date-fns';
import { Check, ChevronLeft, ClipboardCheck, Dumbbell, Eye, Footprints, Link2, Play, Watch, Clock } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, Pill, PrimaryButton, SecondaryButton } from '@/components/ds';
import { Button } from '@/components/ui/button';
import type { WorkoutPlanDay, WorkoutPlanExercise } from '@/hooks/useWorkoutPlan';
import type { WatchWorkout } from '@/lib/watchWorkouts';
import { estimateMinutes, muscleTags } from '@/lib/exerciseLabels';
import { setsRepsLabel } from '@/lib/hebrewTime';
import { cn } from '@/lib/utils';
import { ExercisePreviewSheet } from './ExercisePreviewSheet';

export const WEEKDAY_SHORT = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

/** today = can start now; done = logged; planned = later this week; missed = day passed without it. */
export type DayStatus = 'today' | 'done' | 'planned' | 'missed';

/** The green "done" pill is a button: it opens the details / undo sheet. */
function DonePill({ label, onTap }: { label: string; onTap?: () => void }) {
  const pill = <Pill tone="success" icon={Check}>{label}</Pill>;
  if (!onTap) return pill;
  return (
    <button
      type="button"
      onClick={onTap}
      aria-label={`${label}. פרטים וביטול`}
      className="relative shrink-0 rounded-pill after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-['']"
    >
      {pill}
    </button>
  );
}

const shortDate = (iso: string) => format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso), 'd/M');
const exerciseCount = (n: number) => (n === 1 ? 'תרגיל אחד' : `${n} תרגילים`);

// ── Workout ───────────────────────────────────────────────────────────────────

export function WorkoutCard({
  day, weekday, exercises, status, doneAt, onStart, onManual, onViewSummary, onDoneTap, time, onTime, walkLink, withWalk,
}: {
  day: WorkoutPlanDay;
  weekday: number;
  exercises: WorkoutPlanExercise[] | undefined;
  status: DayStatus;
  doneAt?: string;
  onStart: () => void;
  /** "I did it without the app" — offered while the day can still be marked. */
  onManual?: () => void;
  onViewSummary?: () => void;
  onDoneTap?: () => void;
  /** "HH:mm" from the calendar, and choosing another. */
  time?: string;
  onTime?: () => void;
  /** This week's walk, joined to this workout: marked done together when the workout ends. */
  walkLink?: { on: boolean; onToggle: () => void; label?: string; onChange?: () => void };
  /** Joined: the walk comes first, in this card, and "התחל אימון" starts with it. */
  withWalk?: boolean;
}) {
  // Tap an exercise: its video and how it's done, before starting.
  const [preview, setPreview] = useState<WorkoutPlanExercise | null>(null);
  const meta = exercises
    ? exercises.length > 0
      ? `${exerciseCount(exercises.length)} · כ-${estimateMinutes(exercises)} דק'`
      : 'אין תרגילים'
    : null;

  return (
    <Card className={cn('space-y-3', status === 'today' && 'border-primary/60')}>
      <div className="flex items-start gap-3">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-inner', status === 'done' ? 'bg-success/15 text-success' : 'bg-primary-tint text-primary')}>
          {status === 'done' ? <Check className="h-5 w-5" strokeWidth={2.5} /> : <Dumbbell className="h-5 w-5" strokeWidth={2} />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-card-title leading-tight">{withWalk ? `הליכה + ${day.name}` : day.name}</h3>
          <p className="text-label text-muted-foreground">
            יום {WEEKDAY_SHORT[weekday]}{meta ? ` · ${meta}` : ''}
          </p>
        </div>
        {status === 'today' && <Pill tone="brand">היום</Pill>}
        {status === 'done' && <DonePill label={`בוצע${doneAt ? ` · ${shortDate(doneAt)}` : ''}`} onTap={onDoneTap} />}
        {status === 'planned' && <Pill>מתוכנן</Pill>}
        {status === 'missed' && <Pill>לא בוצע</Pill>}
      </div>
      {time && status !== 'done' && <TimeChip time={time} onTap={onTime} />}

      {withWalk && status === 'today' && (
        <div className="flex items-center gap-3 rounded-inner border border-success/30 bg-success/5 px-3 py-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-inner bg-success/15 text-success">
            <Footprints className="h-5 w-5" strokeWidth={2} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">שלב 1: הליכה</span>
            <span className="block text-label text-muted-foreground">⁦20–30⁩ דק' · קצב רגיל · ואז ישר לאימון</span>
          </span>
        </div>
      )}
      {withWalk && status === 'today' && exercises && exercises.length > 0 && (
        <p className="-mb-1 text-label font-semibold text-muted-foreground">שלב 2: האימון</p>
      )}
      {exercises === undefined ? (
        <Skeleton className="h-24 rounded-inner" />
      ) : exercises.length > 0 ? (
        <>
          <ol className="divide-y divide-border rounded-inner bg-card-inner">
            {exercises.map((pe, i) => {
              const muscle = muscleTags(pe.exercises.muscle_groups)[0];
              const timed = !!pe.is_duration || pe.target_seconds != null;
              return (
                <li key={pe.id}>
                  <button
                    type="button"
                    onClick={() => setPreview(pe)}
                    aria-label={`${pe.exercises.name}: סרטון והסבר`}
                    className="flex min-h-[48px] w-full items-center gap-3 px-3 py-2 text-right active:bg-card"
                  >
                    <span className="w-5 shrink-0 text-center text-label font-bold tabular-nums text-muted-foreground">{i + 1}</span>
                    <span className="min-w-0 flex-1 truncate text-body">{pe.exercises.name}</span>
                    <span className="shrink-0 text-label tabular-nums text-muted-foreground" dir="ltr">{setsRepsLabel(pe.sets, pe.reps_min, pe.reps_max, timed)}</span>
                    {muscle && <span className="shrink-0 rounded-pill bg-card px-2 py-0.5 text-[0.75rem] font-semibold text-muted-foreground">{muscle}</span>}
                    <ChevronLeft className="h-4 w-4 shrink-0 text-muted-foreground" strokeWidth={2} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ol>
          <p className="-mt-1 text-label text-muted-foreground">לחיצה על תרגיל: סרטון והסבר</p>
          <ExercisePreviewSheet exercise={preview} onClose={() => setPreview(null)} />
        </>
      ) : null}

      {status === 'today' && walkLink && (
        <div className={cn('overflow-hidden rounded-inner border transition-colors', walkLink.on ? 'border-primary bg-primary-tint' : 'border-border bg-card-inner')}>
        <button
          type="button"
          role="switch"
          aria-checked={walkLink.on}
          onClick={walkLink.onToggle}
          className="flex min-h-[52px] w-full items-center gap-3 px-3 text-right"
        >
          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-inner', walkLink.on ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground')}>
            <Link2 className="h-5 w-5" strokeWidth={2} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-body font-semibold">{walkLink.on ? walkLink.label ?? 'ההליכה מחוברת לאימון' : 'חיבור ההליכה לאימון'}</span>
            <span className="block text-label text-muted-foreground">
              {walkLink.on ? 'קודם ההליכה, ומיד אחריה האימון. שניהם נספרים' : 'ההליכה של השבוע ואז האימון, בלחיצה אחת'}
            </span>
          </span>
          <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2', walkLink.on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/40')}>
            {walkLink.on && <Check className="h-4 w-4" strokeWidth={3} aria-hidden />}
          </span>
        </button>
        {walkLink.on && walkLink.onChange && (
          <button type="button" onClick={walkLink.onChange} className="min-h-[44px] w-full border-t border-primary/20 text-label font-semibold text-primary-soft">
            בחירת הליכה אחרת לחיבור
          </button>
        )}
        </div>
      )}
      {status === 'today' && (
        <PrimaryButton icon={Play} onClick={onStart} disabled={!exercises || exercises.length === 0}>התחל אימון</PrimaryButton>
      )}
      {(status === 'today' || status === 'missed') && onManual && (
        <SecondaryButton icon={ClipboardCheck} className="w-full" onClick={onManual}>ביצעתי בלי האפליקציה</SecondaryButton>
      )}
      {status === 'done' && onViewSummary && (
        <SecondaryButton icon={Eye} className="w-full" onClick={onViewSummary}>צפה בסיכום</SecondaryButton>
      )}
    </Card>
  );
}

/** The time from the calendar: tap to choose another. */
function TimeChip({ time, onTap }: { time: string; onTap?: () => void }) {
  return (
    <button
      type="button"
      onClick={onTap}
      aria-label={`השעה ${time}. לחיצה לשינוי`}
      className="flex min-h-[48px] w-full items-center gap-2 rounded-inner bg-primary-tint px-3 text-right"
    >
      <Clock className="h-5 w-5 shrink-0 text-primary" strokeWidth={2} aria-hidden />
      <span className="text-card-title font-bold tabular-nums text-foreground" dir="ltr">{time}</span>
      <span className="flex-1 text-left text-label font-semibold text-primary-soft">שינוי שעה</span>
    </button>
  );
}

// ── Walk ──────────────────────────────────────────────────────────────────────

export function WalkCard({
  weekday, status, watchWalk, onMark, onManual, onStartGps, onDoneTap, time, onTime, onRemove, note,
}: {
  weekday: number;
  status: DayStatus;
  /** A walk the watch/health app logged that day, if any. */
  watchWalk?: WatchWorkout;
  onMark: (source: 'manual' | 'late' | 'watch') => Promise<boolean>;
  /** Opens the "I walked" sheet (minutes, km). */
  onManual?: () => void;
  /** Starts a GPS-tracked walk. */
  onStartGps?: () => void;
  onDoneTap?: () => void;
  /** "HH:mm" from the calendar, and choosing another. */
  time?: string;
  onTime?: () => void;
  /** Takes the walk out of the plan (from weeks 7–8, when steps are what counts). */
  onRemove?: () => void;
  /** A line under the title (e.g. "joined to today's workout", "done with the workout on …"). */
  note?: string;
}) {
  const [busy, setBusy] = useState(false);
  const mark = async (source: 'manual' | 'late' | 'watch') => {
    setBusy(true);
    await onMark(source);
    setBusy(false);
  };
  const missed = status === 'missed';

  return (
    <Card className={cn('space-y-3', status === 'today' && 'border-primary/60')}>
      <div className="flex items-start gap-3">
        <span className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-inner', status === 'done' ? 'bg-success/15 text-success' : 'bg-card-inner text-muted-foreground')}>
          {status === 'done' ? <Check className="h-5 w-5" strokeWidth={2.5} /> : <Footprints className="h-5 w-5" strokeWidth={2} />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-card-title leading-tight">הליכה</h3>
          <p className="text-label text-muted-foreground">⁦20–30⁩ דק' · קצב רגיל · יום {WEEKDAY_SHORT[weekday]}</p>
          {note && (
            <p className="mt-0.5 flex items-center gap-1 text-label font-semibold text-primary-soft">
              <Link2 className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden />
              {note}
            </p>
          )}
        </div>
        {status === 'today' && <Pill tone="brand">היום</Pill>}
        {status === 'done' && <DonePill label="בוצעה" onTap={onDoneTap} />}
        {status === 'planned' && <Pill>מתוכננת</Pill>}
        {missed && <Pill>פוספס</Pill>}
      </div>
      {time && status !== 'done' && <TimeChip time={time} onTap={onTime} />}

      {watchWalk && (status === 'today' || missed) && (
        <div className="space-y-3 rounded-inner bg-primary-tint p-3">
          <p className="flex items-start gap-2 text-body">
            <Watch className="mt-0.5 h-5 w-5 shrink-0 text-primary" strokeWidth={2} />
            השעון רשם הליכה{watchWalk.duration_min ? ` של ${Math.round(watchWalk.duration_min)} דק'` : ''} ב-{format(new Date(watchWalk.started_at), 'HH:mm')}. לסמן אותה?
          </p>
          <PrimaryButton size="default" icon={Check} disabled={busy} onClick={() => mark('watch')}>כן, סמנו</PrimaryButton>
        </div>
      )}

      {/* Live walk tracking isn't built yet, so "I walked" is the main action today. */}
      {status === 'today' && !watchWalk && onStartGps && (
        <PrimaryButton icon={Play} disabled={busy} onClick={onStartGps}>התחל הליכה</PrimaryButton>
      )}
      {status === 'today' && !watchWalk && onManual && (
        <SecondaryButton icon={Footprints} className="w-full" disabled={busy} onClick={onManual}>ביצעתי הליכה</SecondaryButton>
      )}
      {missed && !watchWalk && onManual && (
        <SecondaryButton icon={Footprints} className="w-full" disabled={busy} onClick={onManual}>ביצעתי הליכה</SecondaryButton>
      )}
      {onRemove && (
        <button type="button" onClick={onRemove} className="min-h-[44px] w-full text-label font-semibold text-muted-foreground">
          הסרת ההליכה מהתוכנית
        </button>
      )}
    </Card>
  );
}

// ── Planned by the trainee ────────────────────────────────────────────────────

/**
 * A walk / workout the trainee added to the calendar (once or on fixed days):
 * the same card as the program's, in green so it's told apart, with the same
 * actions — start it in the app, or mark it done.
 */
export function OwnPlanCard({
  type, title, time, minutes, repeat, exercises, status, onStart, onDone, onDoneTap, onMore,
}: {
  type: 'walk' | 'workout';
  title: string;
  /** "HH:mm" */
  time: string;
  minutes?: number;
  repeat?: boolean;
  /** A workout from "האימונים שלי": how many exercises. */
  exercises?: number;
  status: DayStatus;
  /** Start it: the GPS walk, or the workout player. */
  onStart?: () => void;
  /** "I did it" — marks it done. */
  onDone?: () => Promise<void>;
  onDoneTap?: () => void;
  /** The planned item's sheet: the calendar, cancelling it. */
  onMore: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const Icon = type === 'walk' ? Footprints : Dumbbell;
  const done = async () => {
    if (!onDone) return;
    setBusy(true);
    await onDone();
    setBusy(false);
  };
  const rest = [
    minutes ? `${minutes} דק'` : null,
    exercises ? exerciseCount(exercises) : null,
    repeat ? 'קבוע' : null,
  ].filter(Boolean).join(' · ');

  return (
    <Card className={cn('space-y-3 border-success/40', status === 'today' && 'border-success/70')}>
      <button type="button" onClick={onMore} className="flex w-full items-start gap-3 text-right" aria-label={`${title}: אפשרויות`}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-inner bg-success/15 text-success">
          {status === 'done' ? <Check className="h-5 w-5" strokeWidth={2.5} /> : <Icon className="h-5 w-5" strokeWidth={2} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-card-title leading-tight">{title}</span>
          <span className="block text-label text-muted-foreground"><span dir="ltr">{time}</span>{rest ? ` · ${rest}` : ''}</span>
        </span>
        {status === 'done' ? null : <Pill tone="success">שלי</Pill>}
      </button>
      {status === 'done' && (
        <div className="flex justify-start">
          <DonePill label={type === 'walk' ? 'בוצעה' : 'בוצע'} onTap={onDoneTap} />
        </div>
      )}

      {status === 'today' && onStart && (
        <Button size="lg" className="w-full bg-success text-base font-bold text-success-foreground hover:bg-success/90" onClick={onStart} disabled={busy}>
          <Play strokeWidth={2} aria-hidden />
          {type === 'walk' ? 'התחל הליכה' : 'התחל אימון'}
        </Button>
      )}
      {(status === 'today' || status === 'missed') && onDone && (
        <SecondaryButton icon={type === 'walk' ? Footprints : ClipboardCheck} className="w-full" disabled={busy} onClick={done}>
          {type === 'walk' ? 'ביצעתי הליכה' : 'ביצעתי אימון'}
        </SecondaryButton>
      )}
    </Card>
  );
}
