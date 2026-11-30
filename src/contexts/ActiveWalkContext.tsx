import { createContext, useContext, useRef, useState, ReactNode, MutableRefObject } from 'react';

/** What the mini bar shows while the walk screen is hidden. */
export interface WalkLive {
  active: boolean;
  movingSec: number;
  distance: number;
}

interface ActiveWalkContextValue {
  /** The walk screen is mounted (from opening it until it's saved, deleted or closed). */
  open: boolean;
  /** Shown on top, or hidden while the trainee looks around the app (it keeps tracking). */
  isVisible: boolean;
  live: MutableRefObject<WalkLive>;
  start: () => void;
  minimize: () => void;
  maximize: () => void;
  end: () => void;
}

const ActiveWalkContext = createContext<ActiveWalkContextValue | null>(null);

/**
 * The GPS walk lives at the app's root (like the active workout), so leaving
 * its screen to look at the app doesn't stop it: it's hidden, not unmounted.
 */
export function ActiveWalkProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [isVisible, setIsVisible] = useState(false);
  const live = useRef<WalkLive>({ active: false, movingSec: 0, distance: 0 });

  const start = () => {
    if (!open) live.current = { active: false, movingSec: 0, distance: 0 };
    setOpen(true);
    setIsVisible(true);
  };
  const end = () => {
    setOpen(false);
    setIsVisible(false);
    live.current = { active: false, movingSec: 0, distance: 0 };
  };

  return (
    <ActiveWalkContext.Provider
      value={{ open, isVisible, live, start, minimize: () => setIsVisible(false), maximize: () => setIsVisible(true), end }}
    >
      {children}
    </ActiveWalkContext.Provider>
  );
}

export function useActiveWalk() {
  const ctx = useContext(ActiveWalkContext);
  if (!ctx) throw new Error('useActiveWalk must be used within ActiveWalkProvider');
  return ctx;
}
