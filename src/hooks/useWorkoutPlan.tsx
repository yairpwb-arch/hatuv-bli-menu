import { withTime } from '@/lib/timedExercise';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useActivityUnlocks } from '@/hooks/useActivityUnlocks';

export interface WorkoutPlan {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
}

export interface WorkoutPlanDay {
  id: string;
  plan_id: string;
  day_number: number;
  name: string;
  description: string | null;
  notes: string | null;
  /** Built ahead, waiting for this video to be watched; none = open from the start. */
  unlocks_with?: string | null;
  /** Switched off by a coach: out of the trainee's sight. */
  is_active?: boolean;
  /** How many times a week (set by the coach, 1–7; 7 = every day, set by itself). */
  times_per_week?: number;
}

export interface Exercise {
  id: string;
  name: string;
  description: string | null;
  muscle_groups: string[] | null;
  equipment: string | null;
  media_url: string | null;
  /** Its video in the Bunny collection "Exercise" (the only media used). */
  video_id?: string | null;
  difficulty: string | null;
}

export interface WorkoutPlanExercise {
  id: string;
  plan_day_id: string;
  exercise_id: string;
  sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  /** Done for a time per set, not reps (a built workout's time, or a plan's is_duration). */
  target_seconds?: number | null;
  /** A plan exercise done for a time: reps_min / reps_max are seconds. */
  is_duration?: boolean;
  notes: string | null;
  sort_order: number;
  exercises: Exercise;
}

export interface UserWorkoutAssignment {
  id: string;
  user_id: string;
  plan_id: string;
  is_active: boolean;
  start_date: string | null;
  created_at: string;
  workout_plans: WorkoutPlan;
}

export function useWorkoutPlan() {
  const { user, currentDay } = useAuth();

  const assignmentQuery = useQuery({
    queryKey: ['workout-assignment', user?.id],
    queryFn: async () => {
      if (!user) return null;

      const { data, error } = await (supabase as any)
        .from('user_workout_assignments')
        .select(`*, workout_plans (*)`)
        .eq('user_id', user.id)
        .eq('is_active', true)
        .maybeSingle();

      if (error) {
        console.error('Error fetching workout assignment:', error);
        return null;
      }

      return data as UserWorkoutAssignment | null;
    },
    enabled: !!user,
  });

  const unlocks = useActivityUnlocks(user?.id);
  const assignment = assignmentQuery.data ?? null;
  const plan = assignment?.workout_plans ?? null;

  const planDaysQuery = useQuery({
    queryKey: ['workout-plan-days', plan?.id],
    queryFn: async () => {
      if (!plan) return [];

      const { data, error } = await (supabase as any)
        .from('workout_plan_days')
        .select('*')
        .eq('plan_id', plan.id)
        .order('day_number', { ascending: true });

      if (error) {
        console.error('Error fetching workout plan days:', error);
        return [];
      }

      return (data ?? []) as WorkoutPlanDay[];
    },
    enabled: !!plan?.id,
  });

  // A day built ahead stays out of sight until its video is watched; one a coach switched off, until it's back on.
  const planDays = (planDaysQuery.data ?? []).filter(
    (d) => d.is_active !== false && (!d.unlocks_with || unlocks.unlocked.has(d.unlocks_with)),
  );

  const totalDaysInPlan = planDays.length;
  const todayPlanDay: WorkoutPlanDay | null =
    totalDaysInPlan > 0
      ? planDays[(currentDay - 1) % totalDaysInPlan] ?? null
      : null;

  // Fetch exercises for today's plan day (for active session)
  const exercisesQuery = useQuery({
    queryKey: ['workout-plan-exercises', todayPlanDay?.id],
    queryFn: async () => {
      if (!todayPlanDay) return [];

      const { data, error } = await (supabase as any)
        .from('workout_plan_exercises')
        .select(`*, exercises (*)`)
        .eq('plan_day_id', todayPlanDay.id)
        .order('sort_order', { ascending: true });

      if (error) {
        console.error('Error fetching workout exercises:', error);
        return [];
      }

      return ((data ?? []) as WorkoutPlanExercise[]).map(withTime);
    },
    enabled: !!todayPlanDay?.id,
  });

  const todayExercises = exercisesQuery.data ?? [];
  const isLoading = assignmentQuery.isLoading || planDaysQuery.isLoading || unlocks.isLoading;

  return {
    assignment,
    plan,
    planDays,
    todayPlanDay,
    todayExercises,
    isLoading,
  };
}
