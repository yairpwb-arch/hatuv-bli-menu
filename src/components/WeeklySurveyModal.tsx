import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useHabits } from '@/hooks/useHabits';
import { useWorkoutPlan } from '@/hooks/useWorkoutPlan';
import { BottomSheet, PrimaryButton, SecondaryButton } from '@/components/ds';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { NumberField, OptionList } from '@/components/onboarding/inputs';
import { MEASURES, MeasurementsStep, type MeasureKey } from '@/components/onboarding/BodySteps';
import { MeasureValues, isMeasureDue, saveMeasurements } from '@/hooks/useMeasurements';
import { MEASUREMENTS_CHANGED } from '@/components/profile/MeasurementsCard';
import { cn } from '@/lib/utils';
import { saveDayWeight } from '@/lib/weightLog';
import { type TextRow, customAnswerText, customAnswered, customOptions, textsFor, useQuestionnaireTexts } from '@/lib/questionnaireTexts';
import { selectionHaptic, successHaptic } from '@/lib/native';
import {
  HABIT_SCALE, IMPROVE, PROGRESS_AMOUNT, SurveyItem, T, WORKOUT_FEEL, YES_NO,
  hasWorkoutQuestions, labelOf, say, workoutsStartWeek,
} from '@/lib/weeklySurvey';

// weekly_checkin, program_content.unlocks and the plan tables aren't all in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

interface Props {
  open: boolean;
  onClose: () => void;
  currentWeek: number;
  externalLink?: string;
}

type Answers = Record<string, unknown>;

const draftKey = (userId: string, week: number) => `survey_v2_draft_${userId}_week_${week}`;
function loadDraft(userId: string, week: number): Answers | null {
  try {
    const raw = localStorage.getItem(draftKey(userId, week));
    return raw ? (JSON.parse(raw) as Answers) : null;
  } catch {
    return null;
  }
}
function saveDraft(userId: string, week: number, a: Answers) {
  try {
    localStorage.setItem(draftKey(userId, week), JSON.stringify(a));
  } catch {
    // Without storage the draft just isn't kept.
  }
}
function clearDraft(userId: string, week: number) {
  try {
    localStorage.removeItem(draftKey(userId, week));
  } catch {
    // Nothing to clear.
  }
}

/** Survey questions for habits whose name is a rule rather than something to rate (by visual key). */
const SLEEP_TITLE = 'שינה: הלכת לישון וקמת בשעות הקבועות שלך';

export default function WeeklySurveyModal({ open, onClose, currentWeek }: Props) {
  const { user, profile, currentDay, planDays: programDays } = useAuth();
  const gender = (profile as { gender?: string | null } | null)?.gender ?? null;
  const today = format(new Date(), 'yyyy-MM-dd');
  const { habits, isLoading: habitsLoading } = useHabits(user?.id, currentDay, today, programDays);
  const { planDays, isLoading: planLoading } = useWorkoutPlan();

  const [answers, setAnswers] = useState<Answers>({});
  const [doneAlready, setDoneAlready] = useState(false);
  const [workoutsFromWeek, setWorkoutsFromWeek] = useState<number | null>(null);
  const [exerciseNames, setExerciseNames] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [attempted, setAttempted] = useState(false);
  // Every two months the survey also asks for the circumferences.
  const [measureDue, setMeasureDue] = useState(false);
  const [lastMeasure, setLastMeasure] = useState<{ at: string; values: MeasureValues } | null>(null);

  // The habits asked about: this week's, the ones the trainee ticks (bonus ones left out).
  // The same habit twice (one added by hand next to the program's, e.g. "מנת חלבון בכל ארוחה"
  // beside "חלבון בכל ארוחה"): asked once.
  const surveyHabits = useMemo(() => {
    const norm = (s: string) => s.replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
    const kept: typeof habits = [];
    for (const h of habits.filter((x) => !x.is_bonus)) {
      const n = norm(h.name);
      const twin = kept.find((k) => {
        const m = norm(k.name);
        return (!!h.visual_key && h.visual_key === k.visual_key) || (Math.min(n.length, m.length) >= 8 && (n.includes(m) || m.includes(n)));
      });
      if (!twin) kept.push(h);
    }
    return kept;
  }, [habits]);
  /** A clear question where the habit's name is a rule, not a question (the sleep formula). */
  // The texts as the coaches edited them (admin → שאלונים), over the code's defaults.
  const { data: textRows } = useQuestionnaireTexts();
  const tx = textsFor(textRows, 'weekly');
  const tw = textsFor(textRows, 'workout');
  const W = {
    weight: say(tx.title('weight', T.weight), gender),
    weightHint: tx.subtitle('weight', T.weightHint),
    measure: tx.title('measurements', 'מדידת היקפים'),
    habits: say(tx.title('habits', T.habitsTitle), gender),
    habitsHint: tx.subtitle('habits', T.habitsHint),
    sleep: say(tx.title('habit_sleep', SLEEP_TITLE), gender),
    section: tw.title('section', T.workoutsTitle),
    feel: (name: string) => say(tw.title('workout_feel', T.workoutFeel), gender).split('{name}').join(name),
    feelHint: tw.subtitle('workout_feel'),
    feelOpts: tw.options('workout_feel', WORKOUT_FEEL),
    progressed: say(tw.title('progressed', T.progressed), gender),
    progressedHint: tw.subtitle('progressed'),
    progressedOpts: tw.options('progressed', YES_NO),
    which: say(tw.title('progressed_which', T.progressedWhich), gender),
    whichHint: tw.subtitle('progressed_which', 'בוחרים תרגיל, ואז בכמה'),
    amountOpts: tw.options('progressed_which', PROGRESS_AMOUNT),
    improve: say(tw.title('improve', T.improve), gender),
    improveHint: tw.subtitle('improve', T.improveHint),
    improveOpts: tw.options('improve', IMPROVE),
    share: say(tw.title('share', T.share), gender),
    shareHint: tw.subtitle('share', T.shareHint),
  };
  const askProgressed = !tw.hidden('progressed');
  const askImprove = !tw.hidden('improve');
  const askShare = !tw.hidden('share');
  const customWeekly = tx.custom;
  const customWorkout = tw.custom;
  /** A clear question where the habit's name is a rule, not a question (the sleep formula). */
  const titleOf = (h: (typeof habits)[number]) => (h.visual_key === 'routine_sleep' ? W.sleep : h.name);
  const askWorkouts = planDays.length > 0 && hasWorkoutQuestions(currentWeek, workoutsFromWeek);

  useEffect(() => {
    if (!open || !user || planLoading) return;
    let gone = false;
    (async () => {
      setIsLoading(true);
      setAttempted(false);
      const [existing, lastWeight, videoRow, exRows, lastM, firstWorkout, onboarding] = await Promise.all([
        db.from('weekly_checkin').select('id').eq('user_id', user.id).eq('week_number', currentWeek).maybeSingle(),
        db.from('weight_log').select('weight').eq('user_id', user.id).order('recorded_at', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        db.from('content_progress').select('completed_at, program_content!inner(unlocks)').eq('user_id', user.id).eq('program_content.unlocks', 'workout_1').order('completed_at').limit(1).maybeSingle(),
        planDays.length
          ? db.from('workout_plan_exercises').select('plan_day_id, sort_order, exercises(name)').in('plan_day_id', planDays.map((d) => d.id)).order('sort_order')
          : Promise.resolve({ data: [] }),
        db.from('body_measurements').select('measured_at, arm_cm, chest_cm, waist_cm, belly_cm').eq('user_id', user.id).order('measured_at', { ascending: false }).limit(1).maybeSingle(),
        db.from('workout_session_logs').select('completed_at').eq('user_id', user.id).not('completed_at', 'is', null).order('completed_at').limit(1).maybeSingle(),
        db.from('onboarding_responses').select('answers').eq('user_id', user.id).maybeSingle(),
      ]);
      if (gone) return;
      setDoneAlready(!!existing.data);
      const lm = lastM.data as { measured_at: string; arm_cm: number | null; chest_cm: number | null; waist_cm: number | null; belly_cm: number | null } | null;
      setMeasureDue(isMeasureDue(lm?.measured_at));
      setLastMeasure(lm ? { at: lm.measured_at, values: { arm: lm.arm_cm ?? undefined, chest: lm.chest_cm ?? undefined, waist: lm.waist_cm ?? undefined, belly: lm.belly_cm ?? undefined } } : null);

      setWorkoutsFromWeek(workoutsStartWeek({
        startDate: profile?.start_date,
        trains: onboarding.data?.answers?.trains,
        openFromStart: planDays.some((d) => !d.unlocks_with),
        firstWorkoutAt: firstWorkout.data?.completed_at,
        videoWatchedAt: videoRow.data?.completed_at,
      }));

      const names: string[] = [];
      for (const r of (exRows.data ?? []) as { exercises: { name: string } | null }[]) {
        const n = r.exercises?.name;
        if (n && !names.includes(n)) names.push(n);
      }
      setExerciseNames(names);

      const startWeight = (lastWeight.data?.weight as number | undefined) ?? profile?.current_weight ?? undefined;
      setAnswers({ weight: startWeight, ...(loadDraft(user.id, currentWeek) ?? {}) });
      setIsLoading(false);
    })();
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, user?.id, currentWeek, planLoading, planDays.length]);

  const set = (key: string, value: unknown) =>
    setAnswers((a) => {
      const next = { ...a, [key]: value };
      if (user) saveDraft(user.id, currentWeek, next);
      return next;
    });

  // ── What's missing (everything but the last, optional question) ──
  const progressedYes = answers.progressed === 'yes';
  const progressedList = (answers.progressed_exercises as string[] | undefined) ?? [];
  const improveList = (answers.improve as string[] | undefined) ?? [];
  const missing: string[] = [];
  const weight = answers.weight as number | undefined;
  if (weight == null || weight < 30 || weight > 300) missing.push('weight');
  for (const h of surveyHabits) if (answers[`habit:${h.id}`] == null) missing.push(`habit:${h.id}`);
  const needs = (rows: TextRow[]) => { for (const r of rows) if (r.required && !customAnswered(r, answers[`custom:${r.key}`])) missing.push(`custom:${r.key}`); };
  needs(customWeekly);
  if (askWorkouts) {
    for (const d of planDays) if (!answers[`workout:${d.id}`]) missing.push(`workout:${d.id}`);
    if (askProgressed && !answers.progressed) missing.push('progressed');
    needs(customWorkout);
    if (askProgressed && progressedYes) {
      if (progressedList.length === 0) missing.push('progressed_exercises');
      for (const n of progressedList) if (!answers[`progress:${n}`]) missing.push('progressed_exercises');
    }
    if (askImprove && improveList.length === 0) missing.push('improve');
    if (askImprove && improveList.includes('other') && String(answers.improve_other ?? '').trim().length < 2) missing.push('improve');
  }
  const bad = (key: string) => attempted && missing.includes(key);

  const submit = async () => {
    if (!user) return;
    setAttempted(true);
    if (missing.length > 0) {
      toast.error('יש שאלות שעוד לא ענית עליהן');
      return;
    }
    setIsSaving(true);

    // The answers as asked, readable as is (admin screen, coaching bot).
    const items: SurveyItem[] = [{ key: 'weight', question: W.weight, answer: weight! }];
    const addCustom = (rows: TextRow[]) => {
      for (const r of rows) {
        const v = answers[`custom:${r.key}`];
        if (customAnswered(r, v)) items.push({ key: `custom:${r.key}`, question: say(r.title ?? '', gender), answer: customAnswerText(r, v) });
      }
    };
    const measured = (answers.measurements ?? {}) as MeasureValues;
    const measuredText = MEASURES.filter((x) => measured[x.key] != null).map((x) => `${x.label} ${measured[x.key]}`).join(' · ');
    if (measureDue && measuredText) items.push({ key: 'measurements', question: 'היקפים (ס"מ)', answer: measuredText });
    for (const h of surveyHabits) items.push({ key: `habit:${h.id}`, question: titleOf(h), answer: answers[`habit:${h.id}`] as number });
    addCustom(customWeekly);
    if (askWorkouts) {
      for (const d of planDays) {
        items.push({ key: `workout:${d.id}`, question: W.feel(d.name), answer: labelOf(W.feelOpts, answers[`workout:${d.id}`]) });
      }
      if (askProgressed) items.push({ key: 'progressed', question: W.progressed, answer: labelOf(W.progressedOpts, answers.progressed) });
      if (askProgressed && progressedYes) {
        items.push({
          key: 'progressed_exercises',
          question: W.which,
          answer: progressedList.map((n) => `${n}: ${labelOf(W.amountOpts, answers[`progress:${n}`])}`).join(' · '),
        });
      }
      if (askImprove) {
        items.push({
          key: 'improve',
          question: W.improve,
          answer: improveList
            .map((v) => (v === 'other' ? `אחר: ${String(answers.improve_other ?? '').trim()}` : labelOf(W.improveOpts, v)))
            .join(' · '),
        });
      }
      addCustom(customWorkout);
      const share = String(answers.share ?? '').trim();
      if (askShare && share) items.push({ key: 'share', question: W.share, answer: share });
    }

    const payload = {
      user_id: user.id,
      week_number: currentWeek,
      submitted_at: new Date().toISOString(),
      weight_today: weight,
      answers: { version: 2, workouts: askWorkouts, items },
    };
    const { error } = await db.from('weekly_checkin').upsert(payload, { onConflict: 'user_id,week_number' });
    if (error) {
      setIsSaving(false);
      toast.error('לא נשמר, נסו שוב');
      return;
    }

    // Today's weight: one weigh-in per day (the trigger keeps profiles.current_weight in step).
    const w = await saveDayWeight(user.id, weight, today);
    if (w.error) toast.error('השאלון נשמר, אבל המשקל לא עודכן');

    // The two-monthly measurements, into the measurements history (profile + admin).
    if (measureDue && measuredText) {
      if (await saveMeasurements(user.id, measured)) window.dispatchEvent(new Event(MEASUREMENTS_CHANGED));
      else toast.error('השאלון נשמר, אבל ההיקפים לא נשמרו');
    }

    clearDraft(user.id, currentWeek);
    successHaptic();
    setIsSaving(false);
    toast.success('השאלון נשמר');
    onClose();
  };

  const loading = isLoading || habitsLoading || planLoading;

  return (
    <BottomSheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={`שאלון שבועי · שבוע ${currentWeek}`}
      description={doneAlready ? undefined : '2–3 דקות, וזה עוזר לנו לכוון אתכם'}
    >
      {loading ? (
        <div className="flex justify-center py-12">
          <div className="h-8 w-8 animate-spin rounded-pill border-4 border-primary border-t-transparent" />
        </div>
      ) : doneAlready ? (
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <CheckCircle2 className="h-14 w-14 text-success" strokeWidth={1.75} aria-hidden />
          <p className="text-card-title">מילאת את השאלון של השבוע</p>
          <p className="text-body text-muted-foreground">השאלון הבא ייפתח ביום שישי הבא</p>
          <SecondaryButton className="w-full" onClick={onClose}>סגירה</SecondaryButton>
        </div>
      ) : (
        <div className="space-y-8 pb-2">
          {/* Weight */}
          <Question title={W.weight} hint={W.weightHint} invalid={bad('weight')}>
            <NumberField value={weight} onChange={(v) => set('weight', v)} unit='ק"ג' min={30} max={300} step={0.1} decimals compact />
          </Question>

          {/* Circumferences, every two months */}
          {measureDue && (
            <section className="space-y-3 rounded-card border border-primary/40 bg-primary-tint/40 p-4">
              <div>
                <h3 className="text-card-title">{lastMeasure ? `עברו חודשיים: ${W.measure}` : W.measure}</h3>
                <p className="text-label text-muted-foreground">
                  סרט מדידה רך, צמוד לגוף בלי ללחוץ. פעם בחודשיים, כדי לראות שינוי גם כשהמשקל לא זז.
                  {' '}אין סרט מדידה עכשיו? אפשר לדלג, ונזכיר לך.
                </p>
                {lastMeasure && (
                  <p className="mt-1 text-label text-muted-foreground">
                    בפעם הקודמת ({format(new Date(`${lastMeasure.at}T12:00:00`), 'd/M')}):{' '}
                    {MEASURES.filter((x) => lastMeasure.values[x.key as MeasureKey] != null).map((x) => `${x.label} ${lastMeasure.values[x.key as MeasureKey]}`).join(' · ')}
                  </p>
                )}
              </div>
              <MeasurementsStep value={(answers.measurements ?? {}) as MeasureValues} onChange={(v) => set('measurements', v)} />
            </section>
          )}

          {/* Habits, 1–10 each */}
          {surveyHabits.length > 0 && (
            <section className="space-y-5">
              <div>
                <h3 className="text-card-title">{W.habits}</h3>
                {W.habitsHint && <p className="text-label text-muted-foreground">{W.habitsHint}</p>}
              </div>
              {surveyHabits.map((h) => (
                <Question key={h.id} title={titleOf(h)} invalid={bad(`habit:${h.id}`)} small>
                  <Scale value={answers[`habit:${h.id}`] as number | undefined} onChange={(v) => set(`habit:${h.id}`, v)} label={titleOf(h)} />
                </Question>
              ))}
            </section>
          )}

          {/* Questions the coaches added */}
          {customWeekly.map((r) => (
            <CustomQuestion key={r.key} row={r} gender={gender} value={answers[`custom:${r.key}`]} onChange={(v) => set(`custom:${r.key}`, v)} invalid={bad(`custom:${r.key}`)} />
          ))}

          {/* Workout progress, every second week */}
          {askWorkouts && (
            <section className="space-y-6">
              <h3 className="text-card-title">{W.section}</h3>
              {planDays.map((d) => (
                <Question key={d.id} title={W.feel(d.name)} hint={W.feelHint} invalid={bad(`workout:${d.id}`)}>
                  <OptionList options={W.feelOpts} value={answers[`workout:${d.id}`] as string | undefined} onChange={(v) => set(`workout:${d.id}`, v)} />
                </Question>
              ))}

              {askProgressed && (
                <Question title={W.progressed} hint={W.progressedHint} invalid={bad('progressed')}>
                  <OptionList options={W.progressedOpts} value={answers.progressed as string | undefined} onChange={(v) => set('progressed', v)} />
                </Question>
              )}

              {askProgressed && progressedYes && (
                <Question title={W.which} hint={W.whichHint} invalid={bad('progressed_exercises')}>
                  <div className="flex flex-wrap gap-2">
                    {exerciseNames.map((n) => {
                      const on = progressedList.includes(n);
                      return (
                        <button
                          key={n}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            selectionHaptic();
                            set('progressed_exercises', on ? progressedList.filter((x) => x !== n) : [...progressedList, n]);
                          }}
                          className={cn(
                            'min-h-[44px] rounded-pill border px-4 text-body font-semibold',
                            on ? 'border-primary bg-primary-tint' : 'border-border bg-card',
                          )}
                        >
                          {n}
                        </button>
                      );
                    })}
                  </div>
                  {progressedList.map((n) => (
                    <div key={n} className="mt-4 space-y-2 rounded-inner bg-card-inner p-3">
                      <p className="text-body font-semibold">{n}</p>
                      <div className="grid grid-cols-2 gap-2">
                        {W.amountOpts.map((o) => {
                          const on = answers[`progress:${n}`] === o.value;
                          return (
                            <button
                              key={o.value}
                              type="button"
                              aria-pressed={on}
                              onClick={() => {
                                selectionHaptic();
                                set(`progress:${n}`, o.value);
                              }}
                              className={cn(
                                'min-h-[44px] rounded-inner border px-2 text-label font-semibold',
                                on ? 'border-primary bg-primary-tint' : 'border-border bg-card',
                              )}
                            >
                              {o.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </Question>
              )}

              {askImprove && (
              <Question title={W.improve} hint={W.improveHint} invalid={bad('improve')}>
                <OptionList options={W.improveOpts} multiple value={improveList} onChange={(v) => set('improve', v)} />
                {improveList.includes('other') && (
                  <Input
                    value={String(answers.improve_other ?? '')}
                    onChange={(e) => set('improve_other', e.target.value)}
                    placeholder={T.improveOther}
                    aria-label={T.improveOther}
                    className="mt-3 h-12"
                  />
                )}
              </Question>
              )}

              {customWorkout.map((r) => (
                <CustomQuestion key={r.key} row={r} gender={gender} value={answers[`custom:${r.key}`]} onChange={(v) => set(`custom:${r.key}`, v)} invalid={bad(`custom:${r.key}`)} />
              ))}

              {askShare && (
                <Question title={W.share} hint={W.shareHint}>
                  <Textarea value={String(answers.share ?? '')} onChange={(e) => set('share', e.target.value)} rows={3} aria-label={W.share} />
                </Question>
              )}
            </section>
          )}

          <PrimaryButton className="w-full" onClick={submit} disabled={isSaving}>
            {isSaving ? 'שולח...' : 'שליחת השאלון'}
          </PrimaryButton>
        </div>
      )}
    </BottomSheet>
  );
}

function Question({ title, hint, invalid, small, children }: { title: string; hint?: string; invalid?: boolean; small?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-3">
      <div>
        <p className={cn(small ? 'text-body font-semibold' : 'text-body font-bold', invalid && 'text-destructive')}>{title}</p>
        {hint && <p className="text-label text-muted-foreground">{hint}</p>}
      </div>
      {children}
      {invalid && <p className="text-label text-destructive">צריך לענות על השאלה הזו</p>}
    </div>
  );
}

/** A question the coaches added in the admin, by its kind. */
function CustomQuestion({ row, gender, value, onChange, invalid }: { row: TextRow; gender: string | null; value: unknown; onChange: (v: unknown) => void; invalid?: boolean }) {
  const title = say(row.title ?? '', gender);
  const hint = row.subtitle ? say(row.subtitle, gender) : row.required ? undefined : 'לא חובה';
  return (
    <Question title={title} hint={hint} invalid={invalid}>
      {row.kind === 'text' && <Input value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} aria-label={title} className="h-12" />}
      {row.kind === 'long_text' && <Textarea value={String(value ?? '')} onChange={(e) => onChange(e.target.value)} rows={3} aria-label={title} />}
      {row.kind === 'number' && (
        <Input type="number" inputMode="decimal" value={value == null ? '' : String(value)} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} aria-label={title} className="h-12" dir="ltr" />
      )}
      {row.kind === 'scale' && <Scale value={value as number | undefined} onChange={onChange} label={title} />}
      {(row.kind === 'single' || row.kind === 'yes_no') && (
        <OptionList options={customOptions(row)} value={value as string | undefined} onChange={onChange} />
      )}
      {row.kind === 'multi' && (
        <OptionList options={customOptions(row)} multiple value={(value as string[] | undefined) ?? []} onChange={onChange} />
      )}
    </Question>
  );
}

/** 1–10 as two rows of five buttons (no slider: one tap, and no default the trainee didn't pick). */
function Scale({ value, onChange, label }: { value: number | undefined; onChange: (v: number) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-5 gap-2" dir="ltr">
      {HABIT_SCALE.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          onClick={() => {
            selectionHaptic();
            onChange(n);
          }}
          className={cn(
            'min-h-[44px] rounded-inner border text-body font-bold tabular-nums',
            value === n ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card',
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}
