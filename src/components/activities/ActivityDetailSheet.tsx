import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { he } from 'date-fns/locale';
import { Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { BottomSheet, SheetActions } from '@/components/ds';
import { WalkMap } from '@/components/walk/WalkMap';
import { supabase } from '@/integrations/supabase/client';
import type { ActivityRow } from '@/hooks/useActivities';
import { INTENSITY, kindInfo } from '@/lib/activityKinds';
import { cn } from '@/lib/utils';
import { decodePath, paceLabel, type Split } from '@/lib/walkTrack';
import { activityPhotoUrls } from '@/lib/activityPhotos';

// activity_tracks isn't in the generated types yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

/** The name the trainee gave it (a walk: "הליכה בפארק"), or the kind's own. */
export const activityTitle = (a: ActivityRow) => a.custom_name?.trim() || kindInfo(a.kind).label;
export const activityDistance = (a: ActivityRow) =>
  a.distance_m == null ? null : kindInfo(a.kind).distance === 'm' ? `${a.distance_m} מ'` : `${(a.distance_m / 1000).toFixed(2)} ק"מ`;
const SOURCE: Record<ActivityRow['source'], string> = { manual: 'נרשם ידנית', gps: 'מעקב GPS', player: 'נגן האימון', watch: 'מהשעון' };

/**
 * A saved activity, the way it looked at the end: the route on the map (GPS
 * walks), time, distance, pace, steps, calories and the per-km splits — then
 * "עריכה" and "מחיקה" (deleting asks first).
 */
export function ActivityDetailSheet({ activity, onClose, onEdit, onDelete }: {
  activity: ActivityRow | null;
  onClose: () => void;
  onEdit: (a: ActivityRow) => void;
  onDelete: (a: ActivityRow) => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [track, setTrack] = useState<{ route: { lat: number; lng: number }[]; splits: Split[] } | null>(null);
  const [kept, setKept] = useState<ActivityRow | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  // Keeps showing the activity while the sheet closes / the delete question is open.
  useEffect(() => {
    if (activity) setKept(activity);
  }, [activity]);
  const a = activity ?? kept;

  useEffect(() => {
    setPhotoUrl(null);
    const path = activity?.photo_path;
    if (!path) return;
    let gone = false;
    activityPhotoUrls([path]).then((m) => !gone && setPhotoUrl(m.get(path) ?? null));
    return () => {
      gone = true;
    };
  }, [activity]);

  useEffect(() => {
    setTrack(null);
    if (!activity || activity.source !== 'gps') return;
    let gone = false;
    db.from('activity_tracks')
      .select('path, splits')
      .eq('activity_id', activity.id)
      .maybeSingle()
      .then(({ data }: { data: { path: string; splits: Split[] | null } | null }) => {
        if (gone || !data?.path) return;
        setTrack({ route: decodePath(data.path), splits: Array.isArray(data.splits) ? data.splits : [] });
      });
    return () => {
      gone = true;
    };
  }, [activity]);

  if (!a) return null;

  // Numbers alone in the tile (read left to right), the unit in the label under them.
  const km = a.distance_m != null && kindInfo(a.kind).distance !== 'm';
  const stats = ([
    a.duration_min ? (a.duration_min >= 60 ? [`${Math.floor(a.duration_min / 60)}:${String(a.duration_min % 60).padStart(2, '0')}`, 'שעות'] : [String(a.duration_min), 'דקות']) : null,
    a.distance_m ? (km ? [(a.distance_m / 1000).toFixed(2), 'ק"מ'] : [String(a.distance_m), 'מטר']) : null,
    a.avg_pace_sec_km ? [paceLabel(a.avg_pace_sec_km), "דק' לק\"מ"] : null,
    a.steps ? [a.steps.toLocaleString('he-IL'), 'צעדים'] : null,
    a.calories ? [`~${a.calories}`, 'קלוריות'] : null,
  ].filter(Boolean) as [string, string][]);

  const rows = ([
    ['מתי', format(new Date(a.started_at), 'EEEE d/M · HH:mm', { locale: he })],
    a.intensity ? ['איך היה', INTENSITY.find((i) => i.value === a.intensity)?.label ?? a.intensity] : null,
    a.note ? ['הערה', a.note] : null,
    ['נרשם', SOURCE[a.source] ?? a.source],
  ].filter(Boolean) as [string, string][]);

  const splits = track?.splits ?? [];
  const fastest = splits.length > 1 ? splits.reduce((x, y) => (y.sec < x.sec ? y : x)) : null;

  return (
    <>
      <BottomSheet open={!!activity && !confirm} onOpenChange={(o) => !o && onClose()} title={activityTitle(a)}>
        <div className="mb-5 space-y-3">
          {photoUrl && (
            <img src={photoUrl} alt={`תמונה מ${activityTitle(a)}`} className="max-h-80 w-full rounded-inner object-cover" />
          )}
          {track && track.route.length > 1 && (
            <div className="h-56 w-full overflow-hidden rounded-inner">
              {/* Keyed by the activity, so the map is drawn afresh for each walk. */}
              <WalkMap key={a.id} route={track.route} summary className="h-full w-full" />
            </div>
          )}

          {stats.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {stats.map(([value, label]) => (
                <div key={label} className="rounded-inner bg-card-inner px-2 py-3 text-center">
                  <p className="text-card-title tabular-nums" dir="ltr">{value}</p>
                  <p className="text-label text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>
          )}

          {splits.length > 0 && (
            <div className="rounded-inner bg-card-inner">
              {splits.map((s) => (
                <div key={s.km} className={cn('flex min-h-[44px] items-center justify-between px-4', s === fastest && 'text-primary')}>
                  <span className="text-body">ק"מ {s.km}{s === fastest ? ' · הכי מהיר' : ''}</span>
                  <span className="text-body font-semibold tabular-nums" dir="ltr">{paceLabel(s.sec)}</span>
                </div>
              ))}
            </div>
          )}

          <dl className="divide-y divide-border rounded-inner bg-card-inner">
            {rows.map(([k, v]) => (
              <div key={k} className="flex min-h-[44px] items-center justify-between gap-3 px-4 py-2">
                <dt className="shrink-0 text-body text-muted-foreground">{k}</dt>
                <dd className="text-left text-body font-semibold" dir="auto">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <SheetActions>
          <Button
            onClick={() => {
              onClose();
              onEdit(a);
            }}
          >
            עריכה
          </Button>
          <Button variant="outline" className="text-destructive" onClick={() => setConfirm(true)}>
            <Trash2 className="h-4 w-4" strokeWidth={2} />
            מחיקה
          </Button>
        </SheetActions>
      </BottomSheet>

      <BottomSheet open={confirm} onOpenChange={(o) => !o && setConfirm(false)} title="למחוק את הפעילות?">
        <p className="mb-4 text-body text-muted-foreground">היא תוסר מההיסטוריה ומהסיכום השבועי.</p>
        <SheetActions>
          <Button variant="outline" onClick={() => setConfirm(false)}>להשאיר</Button>
          <Button
            variant="destructive"
            onClick={async () => {
              setConfirm(false);
              onClose();
              if (!(await onDelete(a))) toast.error('לא נמחק, נסו שוב');
            }}
          >
            מחיקה
          </Button>
        </SheetActions>
      </BottomSheet>
    </>
  );
}
