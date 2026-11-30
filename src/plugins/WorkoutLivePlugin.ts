import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/** One set still to do, in the order the workout will go through them. */
export interface LiveStep {
  /** Where it sits in the workout (exercise / set index), so a tap on the lock screen maps back. */
  ex: number;
  set: number;
  /** "סקוואט עם משקולות" */
  name: string;
  /** "סט 2 מתוך 3" */
  setLabel: string;
  /** "12 ק"ג × 10" / "10 חזרות" / "45 שניות" */
  target: string;
  /** Rest after this set, in seconds (0 = none). */
  restSec: number;
}

export interface LiveState {
  /** The workout's name ("אימון A"). */
  title: string;
  /** The workout clock's start (ms since epoch, pauses already taken out). */
  startedAt: number;
  /** The sets left; steps[0] is the one being done now. */
  steps: LiveStep[];
  /** Sets done / all sets, for "4/12". */
  done: number;
  total: number;
  /** While resting: when the rest ends (ms since epoch). */
  restEndsAt: number | null;
  paused: boolean;
}

/** A set marked done from the lock screen / notification, waiting for the app. */
export interface LiveDone {
  ex: number;
  set: number;
  /** ms since epoch */
  at: number;
}

export interface WorkoutLivePlugin {
  /** Shows (or updates) the lock screen / Dynamic Island / notification. */
  sync(state: LiveState): Promise<void>;
  /** Removes it. */
  end(): Promise<void>;
  /** The sets marked done outside the app since last time (and forgets them). */
  drainDone(): Promise<{ items: LiveDone[] }>;
  addListener(event: 'setDone', cb: () => void): Promise<PluginListenerHandle>;
}

export const WorkoutLive = registerPlugin<WorkoutLivePlugin>('WorkoutLive');
