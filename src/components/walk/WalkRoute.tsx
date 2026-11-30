import { useEffect } from 'react';
import { useActiveWalk } from '@/contexts/ActiveWalkContext';

/**
 * /app/walk opens the walk screen (or brings back the one in progress). The screen
 * itself lives at the app's root (ActiveWalkContext), so leaving it doesn't stop the walk.
 */
export default function WalkRoute() {
  const { start } = useActiveWalk();
  useEffect(() => {
    start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
