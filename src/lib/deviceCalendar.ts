import { Capacitor } from '@capacitor/core';
import { addDays, format } from 'date-fns';
import type { CalEvent } from '@/hooks/useCalendar';
import { SleepSchedule, bedtimeOf, isLegacySleepKey, sleepEventKey, wakeEventKey, wakeOf } from '@/lib/sleepSchedule';

/**
 * Copies calendar events into the phone's own calendar. Each event is copied
 * once per device: the mapping (our key → device event id) is kept locally,
 * since device event ids mean nothing on another phone.
 */

const mapKey = (userId: string) => `deviceCalendarSync:${userId}`;

/** What was copied for one of our events: the phone's event id, its day, and what it looked like. */
interface Copied {
  id: string;
  day?: string;
  sig?: string;
}

function readMap(userId: string): Record<string, Copied> {
  try {
    const raw = JSON.parse(localStorage.getItem(mapKey(userId)) || '{}') as Record<string, string | Copied>;
    // Older versions kept just the id.
    return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? { id: v } : v]));
  } catch {
    return {};
  }
}

function writeMap(userId: string, map: Record<string, Copied>) {
  try {
    localStorage.setItem(mapKey(userId), JSON.stringify(map));
  } catch {
    // Storage blocked: the next sync may add duplicates, nothing worse.
  }
}

export const isDeviceCalendarAvailable = () => Capacitor.isNativePlatform();

/** True once the trainee has copied events to the phone calendar on this device. */
export const hasSyncedToDevice = (userId: string) => Object.keys(readMap(userId)).length > 0;

/**
 * After the sleep hours change: if the trainee already syncs to the phone
 * calendar, replace the next two weeks of wake-up / bedtime events there too.
 */
export async function resyncSleepToDevice(userId: string, s: SleepSchedule): Promise<void> {
  if (!isDeviceCalendarAvailable() || !hasSyncedToDevice(userId)) return;
  const events: CalEvent[] = Array.from({ length: 14 }, (_, i) => {
    const day = addDays(new Date(), i);
    const key = format(day, 'yyyy-MM-dd');
    return [
      { key: wakeEventKey(key, s), source: 'sleep', type: 'wake', title: 'קימה', start: wakeOf(day, s), day: key, hasTime: true, done: false, readOnly: true },
      { key: sleepEventKey(key, s), source: 'sleep', type: 'sleep', title: 'שינה', start: bedtimeOf(day, s), day: key, hasTime: true, done: false, readOnly: true },
    ] as CalEvent[];
  }).flat();
  await syncToDeviceCalendar(userId, events, { ask: false });
}

/** Wake-up / bedtime copies are short markers (5 minutes), not blocks. */
const SLEEP_MARK_MIN = 5;

export type SyncResult = { status: 'ok'; added: number } | { status: 'denied' } | { status: 'unavailable' };

const dayKey = (e: CalEvent) => e.day ?? format(e.start, 'yyyy-MM-dd');

/** When and how the copy should look: a change means delete and add again. */
function times(e: CalEvent) {
  const start = e.hasTime ? e.start : new Date(e.start.getFullYear(), e.start.getMonth(), e.start.getDate());
  const minutes = e.source === 'sleep' || e.source === 'habit' ? SLEEP_MARK_MIN : e.hasTime ? 30 : 24 * 60;
  const end = e.end ?? new Date(start.getTime() + minutes * 60_000);
  return { start, end, sig: `${e.title}|${start.getTime()}|${end.getTime()}|${e.hasTime ? 1 : 0}` };
}

let running: Promise<SyncResult> | null = null;

/**
 * Copies our events into the phone's calendar.
 * - ask: request access (the OS only prompts the first time). Without it, runs only if access was already given.
 * - window: the days these events cover. Copies of ours on those days that are no longer
 *   in the list (moved or deleted) are removed from the phone; a changed time or title is replaced.
 */
export async function syncToDeviceCalendar(
  userId: string,
  events: CalEvent[],
  opts: { ask?: boolean; window?: { from: string; to: string } } = {},
): Promise<SyncResult> {
  if (!isDeviceCalendarAvailable()) return { status: 'unavailable' };
  // One at a time: two syncs together would add the same events twice.
  while (running) await running.catch(() => undefined);
  running = doSync(userId, events, opts.ask ?? true, opts.window);
  try {
    return await running;
  } finally {
    running = null;
  }
}

async function doSync(userId: string, events: CalEvent[], ask: boolean, win?: { from: string; to: string }): Promise<SyncResult> {
  const { CapacitorCalendar, CalendarPermissionScope } = await import('@ebarooni/capacitor-calendar');

  if (ask) {
    // iOS 17+ can grant write-only access, which is all we need. Android has
    // no write-only mode, and inserting needs the default calendar's id.
    const { result } =
      Capacitor.getPlatform() === 'ios'
        ? await CapacitorCalendar.requestWriteOnlyCalendarAccess()
        : await CapacitorCalendar.requestFullCalendarAccess();
    if (result !== 'granted') return { status: 'denied' };
  } else {
    const { result } = await CapacitorCalendar.checkPermission({ scope: CalendarPermissionScope.WRITE_CALENDAR });
    if (result !== 'granted') return { status: 'denied' };
  }

  const map = readMap(userId);
  const current = new Map(events.map((e) => [e.key, e]));
  const remove = async (key: string) => {
    try {
      await CapacitorCalendar.deleteEvent({ id: map[key].id });
    } catch (err) {
      console.warn('[deviceCalendar] could not remove', key, err);
    }
    delete map[key];
  };

  // A day whose sleep hours changed: remove the old copy before adding the new
  // one. The old all-night "שינה" blocks go entirely, whatever the day.
  const isSleepKey = (k: string) => k.startsWith('sleep:') || k.startsWith('wake:') || k.startsWith('habit:');
  const dayOf = (k: string) => `${k.split(':')[0]}:${k.split(':')[1]}`;
  const days = new Set(events.filter((e) => isSleepKey(e.key)).map((e) => dayOf(e.key)));
  for (const key of Object.keys(map)) {
    const c = map[key];
    const inWindow = !!win && !!c.day && c.day >= win.from && c.day <= win.to;
    const stale =
      isLegacySleepKey(key) ||
      (isSleepKey(key) && !current.has(key) && days.has(dayOf(key))) ||
      // Moved or deleted in the app.
      (inWindow && !current.has(key));
    if (stale) await remove(key);
  }

  let added = 0;
  for (const e of events) {
    const t = times(e);
    const had = map[e.key];
    if (had) {
      // Copied by an older version (no fingerprint): leave it, just note it.
      if (!had.sig) {
        map[e.key] = { ...had, day: dayKey(e), sig: t.sig };
        continue;
      }
      if (had.sig === t.sig) continue;
      await remove(e.key); // a new time or title
    }
    try {
      const { id } = await CapacitorCalendar.createEvent({
        title: e.title,
        startDate: t.start.getTime(),
        endDate: t.end.getTime(),
        isAllDay: !e.hasTime,
        description: 'חטוב בלי תפריט',
      });
      map[e.key] = { id, day: dayKey(e), sig: t.sig };
      added++;
    } catch (err) {
      console.warn('[deviceCalendar] could not add', e.key, err);
    }
  }
  writeMap(userId, map);
  return { status: 'ok', added };
}
