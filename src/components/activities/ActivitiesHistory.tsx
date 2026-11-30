import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { decodePath } from '@/lib/walkTrack';
import { RouteThumb } from '@/components/walk/RouteThumb';
import { activityPhotoUrls } from '@/lib/activityPhotos';
import { format } from 'date-fns';
import { he } from 'date-fns/locale';
import { Card } from '@/components/ds';
import type { ActivityRow } from '@/hooks/useActivities';
import { kindInfo } from '@/lib/activityKinds';
import type { WatchWorkout } from '@/lib/watchWorkouts';
import { ActivityDetailSheet, activityDistance as distanceOf, activityTitle as titleOf } from './ActivityDetailSheet';

/** Watch workouts that an activity already covers (same kind of thing, about the same time) aren't shown twice. */
export function withoutDuplicates(watch: WatchWorkout[], activities: ActivityRow[]): WatchWorkout[] {
  const family = (k: string) => (k === 'strength_gym' || k === 'strength_home' || k === 'strength' ? 'strength' : k === 'hike' ? 'walk' : k);
  return watch.filter(
    (w) =>
      !activities.some(
        (a) => family(a.kind) === family(w.kind) && Math.abs(new Date(a.started_at).getTime() - new Date(w.started_at).getTime()) < 45 * 60_000,
      ),
  );
}

/**
 * Activities in the history list, each with its own icon. Tapping one shows
 * everything that was saved (route, numbers, splits), with "עריכה" and "מחיקה".
 */
export function ActivitiesHistory({ activities, onEdit, onDelete }: {
  activities: ActivityRow[];
  onEdit: (a: ActivityRow) => void;
  onDelete: (a: ActivityRow) => Promise<boolean>;
}) {
  const [open, setOpen] = useState<ActivityRow | null>(null);
  // Workouts from the plan / the player are listed with the sessions already.
  const list = activities.filter((a) => a.status === 'done' && !a.session_id);
  // GPS walks show a small drawing of their route (the trainee's own tracks only).
  const [routes, setRoutes] = useState<Map<string, { lat: number; lng: number }[]>>(new Map());
  const gpsIds = list.filter((a) => a.source === 'gps').map((a) => a.id).join(',');
  useEffect(() => {
    if (!gpsIds) return;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (supabase as any)
      .from('activity_tracks')
      .select('activity_id, path')
      .in('activity_id', gpsIds.split(','))
      .then(({ data }: { data: { activity_id: string; path: string }[] | null }) =>
        setRoutes(new Map((data ?? []).map((r) => [r.activity_id, decodePath(r.path)]))),
      );
  }, [gpsIds]);
  // A photo the trainee added comes first (then the route drawing, then the icon).
  const [photos, setPhotos] = useState<Map<string, string>>(new Map());
  const photoPaths = list.map((a) => a.photo_path).filter(Boolean).join(',');
  useEffect(() => {
    if (!photoPaths) return;
    activityPhotoUrls(photoPaths.split(',')).then(setPhotos);
  }, [photoPaths]);
  if (list.length === 0) return null;

  return (
    <>
      <Card className="space-y-2">
        <h3 className="text-card-title">פעילויות</h3>
        <ul className="divide-y divide-border">
          {list.map((a) => {
            const { Icon } = kindInfo(a.kind);
            const meta = [a.duration_min ? `${a.duration_min} דק'` : null, distanceOf(a)].filter(Boolean).join(' · ');
            return (
              <li key={a.id}>
                <button type="button" onClick={() => setOpen(a)} className="flex min-h-[56px] w-full items-center gap-3 py-2 text-right">
                  {a.photo_path && photos.get(a.photo_path) ? (
                    <img src={photos.get(a.photo_path)} alt="" className="h-12 w-12 shrink-0 rounded-inner object-cover" />
                  ) : routes.get(a.id) ? (
                    <RouteThumb route={routes.get(a.id)!} className="h-12 w-12 shrink-0 rounded-inner bg-card-inner" />
                  ) : (
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-inner bg-card-inner text-primary">
                      <Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{titleOf(a)}</span>
                    <span className="block text-label text-muted-foreground">
                      {format(new Date(a.started_at), 'EEEE d/M', { locale: he })}
                      {meta ? ` · ${meta}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <ActivityDetailSheet activity={open} onClose={() => setOpen(null)} onEdit={onEdit} onDelete={onDelete} />
    </>
  );
}
