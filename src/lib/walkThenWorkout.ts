import { format } from 'date-fns';

/**
 * "Walk, then the workout": the joined start. The workout card sends the trainee to the
 * walk; once the walk is saved, the workouts page starts that workout by itself.
 */
const PENDING = 'walk-then-workout';
const READY = 'walk-then-workout:ready';
const today = () => format(new Date(), 'yyyy-MM-dd');

const read = (key: string): string | null => {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const v = JSON.parse(raw) as { dayId: string; date: string };
    return v.date === today() ? v.dayId : null;
  } catch {
    return null;
  }
};
const write = (key: string, dayId: string | null) => {
  try {
    if (dayId) sessionStorage.setItem(key, JSON.stringify({ dayId, date: today() }));
    else sessionStorage.removeItem(key);
  } catch { /* private mode */ }
};

/** The joined start: this plan day's workout comes right after the walk. */
export const queueWorkoutAfterWalk = (dayId: string) => write(PENDING, dayId);

/** The walk was saved: its workout (if one was waiting) is ready to start. */
export function walkSaved() {
  const dayId = read(PENDING);
  write(PENDING, null);
  if (dayId) write(READY, dayId);
}

/** The workout to start now (once), if a joined walk was just saved. */
export function takeReadyWorkout(): string | null {
  const dayId = read(READY);
  write(READY, null);
  return dayId;
}
