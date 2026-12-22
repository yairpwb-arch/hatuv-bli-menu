/**
 * A plan workout can be done several times a week (workout_plan_days.times_per_week, 1–7,
 * set by the coach). Its days live in one workout_day_schedule row: `weekday` (the first)
 * plus `extra_weekdays` (the rest). One row per workout keeps older app versions working.
 */

export interface ScheduleRow {
  plan_day_id: string;
  weekday: number;
  extra_weekdays?: number[] | null;
}

/** Every day of a row, first one first, no repeats. */
export function rowDays(r: Pick<ScheduleRow, 'weekday' | 'extra_weekdays'>): number[] {
  return [...new Set([r.weekday, ...(r.extra_weekdays ?? [])])].filter((d) => d >= 0 && d <= 6);
}

/** One entry per workout per day (what used to be one row per workout). */
export function expandSchedule<T extends ScheduleRow>(rows: T[]): (T & { weekday: number })[] {
  return rows.flatMap((r) => rowDays(r).map((weekday) => ({ ...r, weekday })));
}

/** Workout → its days. */
export function daysByWorkout(rows: ScheduleRow[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const r of rows) m.set(r.plan_day_id, [...new Set([...(m.get(r.plan_day_id) ?? []), ...rowDays(r)])]);
  return m;
}

/** How many times a week (1 when not set). */
export const timesPerWeek = (d: { times_per_week?: number | null }) => Math.min(7, Math.max(1, d.times_per_week ?? 1));

/** "פעם בשבוע" / "3 פעמים בשבוע" / "כל יום". */
export function timesLabel(n: number): string {
  if (n >= 7) return 'כל יום';
  if (n === 1) return 'פעם בשבוע';
  if (n === 2) return 'פעמיים בשבוע';
  return `${n} פעמים בשבוע`;
}

/** The row to save for a workout's days (null = no days: delete the row). */
export function rowFor(days: number[]): { weekday: number; extra_weekdays: number[] } | null {
  const list = [...new Set(days)].filter((d) => d >= 0 && d <= 6);
  if (!list.length) return null;
  return { weekday: list[0], extra_weekdays: list.slice(1) };
}
