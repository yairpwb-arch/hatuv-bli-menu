import { useEffect, useState } from 'react';
import { ChevronUp, Footprints } from 'lucide-react';
import { useActiveWalk } from '@/contexts/ActiveWalkContext';
import { clockLabel } from '@/lib/walkTrack';

/** The walk keeps going while its screen is hidden: a bar above the nav to go back to it. */
export function WalkMiniBar({ raised = false }: { raised?: boolean }) {
  const { open, isVisible, maximize, live } = useActiveWalk();
  const [, tick] = useState(0);

  useEffect(() => {
    if (!open || isVisible) return;
    const id = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [open, isVisible]);

  if (!open || isVisible) return null;
  const { active, movingSec, distance } = live.current;

  return (
    <button
      type="button"
      onClick={maximize}
      dir="rtl"
      className="fixed inset-x-3 z-40 flex items-center justify-between rounded-2xl bg-primary px-4 py-3 text-primary-foreground shadow-2xl"
      style={{ bottom: `calc(${raised ? '9rem' : '4.5rem'} + var(--app-safe-bottom))` }}
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground/15">
          <Footprints className="h-4 w-4" />
        </div>
        <div className="text-right">
          <p className="mb-0.5 text-[11px] leading-none opacity-75">{active ? 'הליכה פעילה, לחצו לחזור' : 'הליכה, לחצו לחזור'}</p>
          <p className="text-sm font-bold leading-none">{active ? `${(distance / 1000).toFixed(2)} ק"מ` : 'הליכה עם מפה'}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {active && <span className="font-mono text-sm font-semibold tabular-nums" dir="ltr">{clockLabel(movingSec)}</span>}
        <ChevronUp className="h-4 w-4 opacity-70" />
      </div>
    </button>
  );
}
