import { Dumbbell, Repeat, Timer } from 'lucide-react';
import { BottomSheet, Pill } from '@/components/ds';
import { BunnyLoop } from '@/components/content/BunnyPlayer';
import type { WorkoutPlanExercise } from '@/hooks/useWorkoutPlan';
import { equipmentTag, muscleTags } from '@/lib/exerciseLabels';
import { restLabel, setsRepsLabel } from '@/lib/hebrewTime';

/**
 * An exercise before the workout starts: its video and how it's done, so the trainee
 * knows every exercise in advance. Opens from the workout card's list.
 */
export function ExercisePreviewSheet({ exercise, onClose }: { exercise: WorkoutPlanExercise | null; onClose: () => void }) {
  const ex = exercise?.exercises;
  const tags = ex ? [...muscleTags(ex.muscle_groups), ...(equipmentTag(ex.equipment) ? [equipmentTag(ex.equipment)!] : [])] : [];
  const seconds = !!exercise?.is_duration || exercise?.target_seconds != null;
  return (
    <BottomSheet open={!!exercise} onOpenChange={(o) => !o && onClose()} title={ex?.name ?? ''} icon={Dumbbell}>
      {exercise && ex && (
        <div className="space-y-4 pb-[calc(var(--app-safe-bottom)+16px)]">
          <div className="overflow-hidden rounded-inner bg-card-inner">
            {ex.video_id ? (
              <div className="mx-auto w-full max-w-[16rem]">
                <BunnyLoop videoId={ex.video_id} title={ex.name} />
              </div>
            ) : (
              <div className="flex h-32 flex-col items-center justify-center gap-2 text-muted-foreground">
                <Dumbbell className="h-10 w-10 opacity-40" strokeWidth={2} />
                <span className="text-label">אין עדיין סרטון לתרגיל הזה</span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <Pill icon={seconds ? Timer : Repeat}>
              <span dir="ltr">{setsRepsLabel(exercise.sets, exercise.reps_min, exercise.reps_max, seconds)}</span>
              {seconds ? '' : ' חזרות'}
            </Pill>
            {restLabel(exercise.rest_seconds) && <Pill icon={Timer}>{restLabel(exercise.rest_seconds)}</Pill>}
            {tags.map((t) => <Pill key={t}>{t}</Pill>)}
          </div>

          {ex.description ? (
            <div className="space-y-1">
              <h3 className="text-card-title">איך עושים</h3>
              <p className="whitespace-pre-line text-body text-muted-foreground">{ex.description}</p>
            </div>
          ) : null}
          {exercise.notes && <p className="text-body font-medium text-primary-soft">{exercise.notes}</p>}
        </div>
      )}
    </BottomSheet>
  );
}
