/**
 * Exercise tags in Hebrew only. The library mixes Hebrew muscle names with a
 * few English values (mostly equipment like "dumbbell"); anything we can't
 * translate is dropped rather than shown in English.
 */
import type { WorkoutPlanExercise } from '@/hooks/useWorkoutPlan';

const MUSCLES: Record<string, string> = {
  chest: 'חזה', back: 'גב', shoulders: 'כתפיים', biceps: 'יד קדמית', triceps: 'יד אחורית',
  legs: 'רגליים', quads: 'ארבע ראשי', quadriceps: 'ארבע ראשי', hamstrings: 'המסטרינג', glutes: 'ישבן',
  calves: 'שוקיים', core: 'ליבה', abs: 'בטן', forearms: 'אמות', lats: 'גב רחב', traps: 'טרפזים',
};

const EQUIPMENT: Record<string, string> = {
  dumbbell: 'משקולות', dumbbells: 'משקולות', barbell: 'מוט', bodyweight: 'משקל גוף', machine: 'מכונה', mobility: 'גמישות', 'pull-up bar': 'מתח',
  cable: 'כבלים', band: 'גומייה', bands: 'גומייה', kettlebell: 'קטלבל', bench: 'ספסל',
};

const hasHebrew = (s: string) => /[֐-׿]/.test(s);

function toHebrew(raw: string, dict: Record<string, string>): string | null {
  const v = raw.trim();
  if (!v) return null;
  if (hasHebrew(v)) return v;
  return dict[v.toLowerCase()] ?? null;
}

export function muscleTags(muscles: string[] | null | undefined): string[] {
  const out: string[] = [];
  for (const m of muscles ?? []) {
    const he = toHebrew(m, MUSCLES);
    if (he && !out.includes(he)) out.push(he);
  }
  return out;
}

export function equipmentTag(equipment: string | null | undefined): string | null {
  return equipment ? toHebrew(equipment, EQUIPMENT) : null;
}

/**
 * Rough workout length: ~40s of work per set plus the rest after it, plus a
 * minute to set up each exercise. Rounded to 5 minutes.
 */
export function estimateMinutes(exercises: Pick<WorkoutPlanExercise, 'sets' | 'rest_seconds'>[]): number {
  const seconds = exercises.reduce((sum, e) => sum + e.sets * (40 + (e.rest_seconds ?? 60)) + 60, 0);
  return Math.max(5, Math.round(seconds / 60 / 5) * 5);
}

// ── Exercise types (the library's sections) ──────────────────────────────────

export type ExerciseType = 'gym' | 'bodyweight' | 'dumbbell' | 'pullup' | 'band' | 'mobility';

/** The sections the trainee picks from, in this order. */
export const EXERCISE_TYPES: { value: ExerciseType; label: string }[] = [
  { value: 'gym', label: 'חדר כושר' },
  { value: 'bodyweight', label: 'משקל גוף' },
  { value: 'dumbbell', label: 'משקולות' },
  { value: 'pullup', label: 'מתח' },
  { value: 'band', label: 'גומייה' },
  { value: 'mobility', label: 'גמישות' },
];

/** An exercise's section, from its equipment. */
export function exerciseType(equipment: string | null | undefined): ExerciseType | null {
  const e = (equipment ?? '').trim().toLowerCase();
  if (!e) return null;
  if (e === 'mobility') return 'mobility';
  if (['barbell', 'cable', 'machine', 'bench'].includes(e)) return 'gym';
  if (e.startsWith('dumb')) return 'dumbbell';
  if (e.includes('pull')) return 'pullup';
  if (e.startsWith('band')) return 'band';
  if (e === 'bodyweight') return 'bodyweight';
  return null;
}

export type Posture = 'sitting' | 'standing' | 'lying';
export const POSTURES: { value: Posture; label: string }[] = [
  { value: 'sitting', label: 'בישיבה' },
  { value: 'standing', label: 'בעמידה' },
  { value: 'lying', label: 'בשכיבה' },
];

/** The mobility exercises whose position isn't in their name (as filmed). */
const POSTURE_OF: Record<string, Posture> = {
  // Filmed seated since 16.12.2026.
  'סיבובי כתפיים': 'sitting', 'תנועות צוואר': 'sitting', 'מתיחה מעל הראש עם מקל': 'standing',
  'החזקה בסקוואט עמוק': 'standing', 'המתיחה הכי טובה בעולם': 'standing',
  'חתול-פרה': 'lying', 'תנוחת הילד': 'lying', 'ספר פתוח': 'lying', 'קוברה': 'lying',
  'מתיחת 90-90': 'sitting',
};

/** A mobility exercise's position, from its name and how it's done. */
export function postureOf(name: string, description?: string | null): Posture | null {
  if (POSTURE_OF[name]) return POSTURE_OF[name];
  // A position written in the name wins over words in the description
  // ("חתול-גמל בעמידה" leans on a chair, but it's done standing).
  if (/בשכיבה/.test(name)) return 'lying';
  if (/בישיבה/.test(name)) return 'sitting';
  if (/בעמידה/.test(name)) return 'standing';
  const t = `${name} ${description ?? ''}`;
  if (/בשכיבה|שוכבים|על המיטה|על הגב|קוברה|תנוחת הילד/.test(t)) return 'lying';
  if (/בישיבה|יושבים|כיסא|90-90/.test(t)) return 'sitting';
  if (/בעמידה|עומדים|קיר|משקוף|בכריעה|לאנג'|סקוואט/.test(t)) return 'standing';
  return null;
}

// ── Beginners: everyday movement (the partners' list, 16.12.2026) ───────────

/** Basic mobility for people who want to move better day to day, by position, in the partners' order. */
export const BEGINNER_EXERCISES: { posture: Posture; label: string; names: string[] }[] = [
  {
    posture: 'sitting', label: 'בישיבה (על כיסא יציב)', names: [
      'סיבובי קרסוליים בישיבה', 'מתיחת אחורי ירך בישיבה', 'מתיחת ישבן בישיבה',
      'פתיחת מפשעה וגב תחתון בישיבה', 'סיבוב גב בישיבה', 'מתיחת צד בישיבה',
      'סיבובי כתפיים', 'תנועות צוואר',
    ],
  },
  {
    posture: 'standing', label: 'בעמידה (עם תמיכה של קיר, שולחן או כיסא)', names: [
      'תנועתיות קרסול מול קיר', 'מתיחת שוק על קיר', 'חתול-גמל בעמידה',
      'מתיחת חזה במשקוף', 'מתיחת כופפי ירך בעמידה עם כיסא', 'החלקת ידיים על קיר',
    ],
  },
  {
    posture: 'lying', label: 'בשכיבה (על המיטה)', names: [
      'משיכת ברך לחזה בשכיבה', 'מגבים עם הברכיים בשכיבה', 'פתיחת פרפר בשכיבה', 'התמתחות מלאה בשכיבה',
    ],
  },
];
