import { useEffect, useMemo, useRef, useState } from 'react';
import { addDays, format } from 'date-fns';
import { useCalendar } from '@/hooks/useCalendar';
import { CALENDAR_CHANGED } from '@/lib/localReminders';
import { isDeviceCalendarAvailable, syncToDeviceCalendar } from '@/lib/deviceCalendar';

/** How far ahead the phone's calendar is kept in step. */
const DAYS_AHEAD = 28;

/**
 * Once the trainee gave the app access to the phone's calendar (Settings, or the
 * button on the calendar screen), the next 4 weeks are kept there by themselves:
 * on opening the app, coming back to it, and after any change (a workout moved,
 * an event added or deleted). Never asks for access on its own.
 */
export function useDeviceCalendarSync(userId: string | undefined) {
  const native = isDeviceCalendarAvailable();
  const [today, setToday] = useState(() => new Date().toDateString());
  const todayRef = useRef(today);
  todayRef.current = today;
  const [from, to] = useMemo(() => [new Date(), addDays(new Date(), DAYS_AHEAD)], [today]); // eslint-disable-line react-hooks/exhaustive-deps
  // Off the phone there's nothing to sync: no loading at all.
  const { events, isLoading, reload } = useCalendar(native ? userId : undefined, from, to);

  useEffect(() => {
    if (!native) return;
    const onChange = () => void reload();
    window.addEventListener(CALENDAR_CHANGED, onChange);
    return () => window.removeEventListener(CALENDAR_CHANGED, onChange);
  }, [native, reload]);

  useEffect(() => {
    if (!native) return;
    let handle: { remove: () => void } | undefined;
    let gone = false;
    import('@capacitor/app')
      .then(({ App }) =>
        App.addListener('appStateChange', ({ isActive }) => {
          if (!isActive) return;
          const now = new Date().toDateString();
          if (todayRef.current === now) void reload();
          else setToday(now);
        }),
      )
      .then((h) => {
        if (gone) void h.remove();
        else handle = h;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      handle?.remove();
    };
  }, [native, reload]);

  useEffect(() => {
    if (!native || !userId || isLoading) return;
    const start = new Date().setHours(0, 0, 0, 0);
    // Done activities are a log, not plans: they stay in the app only.
    const upcoming = events.filter((e) => e.source !== 'activity' && e.start.getTime() >= start);
    void syncToDeviceCalendar(userId, upcoming, {
      ask: false,
      window: { from: format(from, 'yyyy-MM-dd'), to: format(to, 'yyyy-MM-dd') },
    }).catch(() => undefined);
  }, [native, userId, events, isLoading, from, to]);
}
