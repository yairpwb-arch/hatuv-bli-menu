import { useEffect, useRef } from 'react';
import { App } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { WorkoutLive, type LiveDone, type LiveState, type WalkLiveState } from '@/plugins/WorkoutLivePlugin';

const native = Capacitor.isNativePlatform();
const quiet = (p: Promise<unknown>) => p.catch(() => undefined);

/**
 * The workout outside the app: on the lock screen and in the Dynamic Island
 * (iPhone), as an ongoing notification (Android). Shows the set now, what's
 * next, the rest countdown and the workout clock, with a "סיימתי סט" button.
 *
 * A set marked done there is kept on the phone until the app is back (or
 * still awake, on Android): then `onDone` gets them, in order, to mark them
 * done here like the "בוצע" button. `state: null` removes it.
 */
export function useWorkoutLive(state: LiveState | null, onDone: (items: LiveDone[]) => void) {
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  const last = useRef('');

  // Whatever is left from an earlier workout isn't this one's.
  useEffect(() => {
    if (!native) return;
    quiet(WorkoutLive.drainDone());
  }, []);

  // Sets marked outside the app: when it tells us, and when we're back in front.
  useEffect(() => {
    if (!native) return;
    const drain = async () => {
      try {
        const { items } = await WorkoutLive.drainDone();
        if (items?.length) onDoneRef.current(items);
      } catch {
        /* an older build without the plugin */
      }
    };
    const handles: Promise<PluginListenerHandle>[] = [
      WorkoutLive.addListener('setDone', drain),
      App.addListener('appStateChange', ({ isActive }) => {
        if (isActive) drain();
      }),
    ];
    return () => {
      handles.forEach((h) => h.then((x) => x.remove()).catch(() => undefined));
    };
  }, []);

  // Show / update (only when something changed).
  useEffect(() => {
    if (!native) return;
    if (!state) {
      if (last.current) quiet(WorkoutLive.end());
      last.current = '';
      return;
    }
    const key = JSON.stringify(state);
    if (key === last.current) return;
    last.current = key;
    quiet(WorkoutLive.sync(state));
  }, [state]);

  // Leaving the workout screen (finished, discarded) takes it away.
  useEffect(
    () => () => {
      if (native) quiet(WorkoutLive.end());
    },
    [],
  );
}

const android = Capacitor.getPlatform() === 'android';

/**
 * The GPS walk in the notification shade (Android): distance, pace, steps and
 * a running clock. It stays put while the walk is on (swiped away, it comes
 * right back) and goes when the walk ends. `state: null` removes it.
 */
export function useWalkLive(state: WalkLiveState | null) {
  const last = useRef('');
  useEffect(() => {
    if (!android) return;
    if (!state) {
      if (last.current) quiet(WorkoutLive.walkEnd());
      last.current = '';
      return;
    }
    const key = JSON.stringify(state);
    if (key === last.current) return;
    last.current = key;
    quiet(WorkoutLive.walkSync(state));
  }, [state]);
  useEffect(
    () => () => {
      if (android) quiet(WorkoutLive.walkEnd());
    },
    [],
  );
}
