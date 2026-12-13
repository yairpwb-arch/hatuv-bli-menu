import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Square, X } from 'lucide-react';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { PrimaryButton, SecondaryButton } from '@/components/ds';
import { useAuth } from '@/hooks/useAuth';
import { useActivities } from '@/hooks/useActivities';
import { INTENSITY } from '@/lib/activityKinds';
import { selectionHaptic, successHaptic, tapHaptic } from '@/lib/native';
import { cn } from '@/lib/utils';
import { keepAwake } from '@/lib/walkNative';
import { clockLabel } from '@/lib/walkTrack';

/**
 * A walk on the treadmill: no location, only a clock. At the end the trainee types in
 * what the treadmill shows (time, distance, calories) and it's saved like any walk.
 */
export function TreadmillWalk({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const acts = useActivities(user?.id);
  const [phase, setPhase] = useState<'ready' | 'active' | 'results'>('ready');
  const [paused, setPaused] = useState(false);
  const [ms, setMs] = useState(0);
  const startedAt = useRef(0);
  const lastTick = useRef(0);

  // The results, as the treadmill shows them.
  const [minutes, setMinutes] = useState('');
  const [km, setKm] = useState('');
  const [calories, setCalories] = useState('');
  const [intensity, setIntensity] = useState<'easy' | 'medium' | 'hard' | null>(null);
  const [saving, setSaving] = useState(false);

  // The clock (keeps the screen on while it runs).
  useEffect(() => {
    if (phase !== 'active') return;
    keepAwake(true);
    lastTick.current = Date.now();
    const t = window.setInterval(() => {
      const now = Date.now();
      if (!paused) setMs((v) => v + (now - lastTick.current));
      lastTick.current = now;
    }, 500);
    return () => {
      window.clearInterval(t);
      keepAwake(false);
    };
  }, [phase, paused]);

  const start = () => {
    tapHaptic();
    startedAt.current = Date.now();
    setMs(0);
    setPaused(false);
    setPhase('active');
  };
  const finish = () => {
    successHaptic();
    setMinutes(String(Math.max(1, Math.round(ms / 60000))));
    setPhase('results');
  };

  const num = (v: string) => {
    const n = Number(v.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const save = async () => {
    const min = num(minutes);
    if (!min) return toast.error('כתבו כמה דקות הלכתם');
    const dist = num(km);
    const cal = num(calories);
    setSaving(true);
    const id = await acts.save({
      kind: 'walk',
      custom_name: 'הליכון',
      started_at: new Date(startedAt.current || Date.now() - min * 60000).toISOString(),
      duration_min: Math.round(min),
      distance_m: dist ? Math.round(dist * 1000) : null,
      intensity,
      note: null,
      source: 'manual',
      replaces: null,
      calories: cal ? Math.round(cal) : null,
      avg_pace_sec_km: dist ? Math.round((min * 60) / dist) : null,
    });
    setSaving(false);
    if (!id) return toast.error('לא נשמר, נסו שוב');
    toast('ההליכה נשמרה');
    onSaved();
  };

  return (
    <div className="fixed inset-0 z-[55] flex flex-col bg-background safe-top" dir="rtl">
      <div className="flex items-center justify-between px-4 pt-3">
        <h1 className="text-screen-title">הליכה בהליכון</h1>
        {phase !== 'active' && (
          <button type="button" onClick={onClose} aria-label="סגירה" className="flex h-11 w-11 items-center justify-center rounded-full bg-card-inner">
            <X className="h-5 w-5" strokeWidth={2} />
          </button>
        )}
      </div>

      {phase !== 'results' ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 px-6">
          <p className="text-[clamp(56px,18vw,88px)] font-bold leading-none tabular-nums" dir="ltr">{clockLabel(ms / 1000)}</p>
          <p className="text-center text-body text-muted-foreground">
            {phase === 'ready'
              ? 'בלי מיקום, רק שעון. בסוף כותבים את מה שההליכון מראה'
              : paused ? 'מושהה' : 'הולכים… בסוף לוחצים "סיום"'}
          </p>
        </div>
      ) : (
        <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-4">
          <p className="text-body text-muted-foreground">מה ההליכון מראה?</p>
          <label className="block space-y-1.5">
            <span className="text-label font-semibold">זמן (דקות)</span>
            <Input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} dir="ltr" className="h-12 text-right" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label font-semibold">מרחק (ק"מ)</span>
            <Input inputMode="decimal" placeholder="למשל 2.4" value={km} onChange={(e) => setKm(e.target.value)} dir="ltr" className="h-12 text-right" />
          </label>
          <label className="block space-y-1.5">
            <span className="text-label font-semibold">קלוריות (לא חובה)</span>
            <Input inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value)} dir="ltr" className="h-12 text-right" />
          </label>
          <div className="space-y-1.5">
            <span className="text-label font-semibold">איך היה?</span>
            <div className="grid grid-cols-3 gap-2">
              {INTENSITY.map((o) => (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => {
                    selectionHaptic();
                    setIntensity((v) => (v === o.value ? null : o.value));
                  }}
                  className={cn('min-h-[44px] rounded-button border text-body font-semibold', intensity === o.value ? 'border-primary bg-primary-tint text-primary' : 'border-border')}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="space-y-2 px-4 pt-3" style={{ paddingBottom: 'calc(0.75rem + var(--app-safe-bottom))' }}>
        {phase === 'ready' && <PrimaryButton icon={Play} onClick={start}>התחלה</PrimaryButton>}
        {phase === 'active' && (
          <div className="grid grid-cols-2 gap-2">
            <SecondaryButton icon={paused ? Play : Pause} onClick={() => { selectionHaptic(); setPaused((p) => !p); }}>
              {paused ? 'המשך' : 'השהיה'}
            </SecondaryButton>
            <PrimaryButton icon={Square} onClick={finish}>סיום</PrimaryButton>
          </div>
        )}
        {phase === 'results' && (
          <PrimaryButton onClick={save} disabled={saving}>{saving ? 'שומר…' : 'שמירת ההליכה'}</PrimaryButton>
        )}
      </div>
    </div>
  );
}
