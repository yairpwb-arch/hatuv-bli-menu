import type { WorkoutPlanExercise } from '@/hooks/useWorkoutPlan';

/** Holds that are done for a time even when a plan forgot to say so (e.g. "פלאנק 120–180"). */
const HOLD_NAME = /פלאנק|החזקה|תלייה|ישיבה על קיר/;

/** A plan exercise done for a time per set (a plank), not reps. */
export function isTimedExercise(pe: Pick<WorkoutPlanExercise, 'target_seconds' | 'is_duration' | 'reps_min'> & { exercises?: { name?: string | null } | null }): boolean {
  if (pe.target_seconds != null || pe.is_duration) return true;
  // Only a high count: "פלאנק 60" is a minute, "פלאנק טאפס 12" stays reps.
  return HOLD_NAME.test(pe.exercises?.name ?? '') && (pe.reps_min ?? 0) >= 20;
}

/**
 * A plan's timed exercise (is_duration: reps_min/reps_max are seconds) gets its time in
 * target_seconds, the one field the workout player and the cards read.
 */
export function withTime<T extends WorkoutPlanExercise>(pe: T): T {
  if (pe.target_seconds != null || !isTimedExercise(pe)) return pe;
  return { ...pe, is_duration: true, target_seconds: pe.reps_min };
}
