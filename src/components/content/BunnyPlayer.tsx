import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { savePosition, savedPosition, signedPlayerUrl } from '@/lib/bunny';

/**
 * A Bunny Stream video in a 16:9 box (the player's own button goes full
 * screen). Starts where the trainee stopped last time, keeps saving the
 * position, and reports the end (onEnded) so the item can be marked watched.
 * Talks to the player through its Player.js messages (postMessage).
 */
export function BunnyEmbed({ videoId, userId, title, autoplay = true, onEnded, className, portrait = false, seek }: {
  videoId: string;
  userId: string;
  title?: string;
  autoplay?: boolean;
  onEnded?: () => void;
  className?: string;
  /** A phone-shaped video (9:16), e.g. the app tour. */
  portrait?: boolean;
  /** Jump here (seconds); `n` changes on every tap, so the same chapter twice still jumps. */
  seek?: { at: number; n: number };
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);
  // The signed player link without a start time, for jumping to a chapter.
  const baseUrl = useRef<string | null>(null);
  const ended = useRef(false);
  const lastSaved = useRef(0);
  // The video's length (from bunny-video) and whether the player's own time events arrive.
  const length = useRef<number | null>(null);
  const heard = useRef(false);
  // The latest callback, so a new function each render doesn't re-wire the listener.
  const endedCb = useRef(onEnded);
  endedCb.current = onEnded;

  useEffect(() => {
    let cancelled = false;
    ended.current = false;
    heard.current = false;
    length.current = null;
    setSrc(null);
    setError(false);
    (async () => {
      const link = await signedPlayerUrl(videoId);
      if (cancelled) return;
      if (!link) return setError(true);
      length.current = link.seconds ?? null;
      const from = savedPosition(userId, videoId);
      const sep = link.url.includes('?') ? '&' : '?';
      baseUrl.current = `${link.url}${sep}preload=true&responsive=true`;
      // Resume a few seconds back, so the trainee catches the thread again.
      setSrc(`${baseUrl.current}&autoplay=${autoplay}${from > 5 ? `&t=${Math.max(0, from - 3)}` : ''}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [videoId, userId, autoplay]);

  // A chapter tapped: the player starts again from there (it doesn't take our
  // messages without the app's origin, so a fresh start time is the sure way).
  useEffect(() => {
    if (!seek || !baseUrl.current) return;
    setSrc(`${baseUrl.current}&autoplay=true&t=${Math.max(0, Math.floor(seek.at))}&n=${seek.n}`);
  }, [seek?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = () => {
    if (ended.current) return;
    ended.current = true;
    savePosition(userId, videoId, 0); // watched: next time from the start
    endedCb.current?.();
  };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  // The player answers our Player.js messages only when it knows the app's origin
  // from the referrer, and the app loads it with none (Android needs that, iOS
  // sends none anyway). So when no time events come, the video counts as watched
  // once the window was open, with the app in front, for the video's whole length.
  useEffect(() => {
    if (!src) return;
    let open = 0;
    const tick = window.setInterval(() => {
      if (heard.current || ended.current || document.visibilityState !== 'visible') return;
      open += 1;
      if (length.current && open >= length.current) finishRef.current();
    }, 1000);
    return () => window.clearInterval(tick);
  }, [src]);

  useEffect(() => {
    const send = (method: string, value?: string) =>
      frame.current?.contentWindow?.postMessage(
        JSON.stringify({ context: 'player.js', version: '0.0.11', method, value, listener: value }),
        '*',
      );
    const finish = () => finishRef.current();
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      let msg: { context?: string; event?: string; value?: { seconds?: number; duration?: number } };
      try {
        msg = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      if (msg?.context !== 'player.js') return;
      if (msg.event === 'ready') {
        send('addEventListener', 'timeupdate');
        send('addEventListener', 'ended');
      } else if (msg.event === 'timeupdate' && msg.value?.seconds != null) {
        const { seconds, duration } = msg.value;
        heard.current = true;
        if (Math.abs(seconds - lastSaved.current) >= 5) {
          lastSaved.current = seconds;
          savePosition(userId, videoId, seconds);
        }
        // Some players skip "ended" when closed on the last frame.
        if (duration && seconds / duration >= 0.97) finish();
      } else if (msg.event === 'ended') {
        finish();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [userId, videoId]);

  return (
    <div
      className={`relative overflow-hidden bg-black ${portrait ? 'mx-auto' : 'w-full'} ${className ?? ''}`}
      // 9:16 as wide as the screen allows while the chapters below stay in view.
      style={portrait ? { aspectRatio: '9 / 16', width: 'min(100%, calc(58dvh * 9 / 16))' } : { paddingTop: '56.25%' }}
    >
      {error ? (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-body text-white/80">
          לא הצלחנו לטעון את הסרטון. בדקו חיבור ונסו שוב.
        </p>
      ) : src ? (
        <iframe
          ref={frame}
          src={src}
          title={title ?? 'סרטון'}
          className="absolute inset-0 h-full w-full border-0"
          allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          // Android's WebView sends "https://localhost" as the referrer, which Bunny's
          // allowed-domains check turns away (the player loads, the video never does).
          // iOS sends none; this makes Android the same.
          referrerPolicy="no-referrer"
        />
      ) : (
        <Loader2 className="absolute inset-0 m-auto h-8 w-8 animate-spin text-white/70" aria-label="טוען" />
      )}
    </div>
  );
}

/** The same video on a full black screen, with a close button. */
export function BunnyPlayer({ videoId, userId, title, onClose, onEnded }: {
  videoId: string;
  userId: string;
  title?: string;
  onClose: () => void;
  onEnded?: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[70] flex flex-col bg-black safe-top" dir="rtl" role="dialog" aria-label={title ?? 'סרטון'}>
      <div className="flex h-14 items-center gap-2 px-2">
        <button type="button" onClick={onClose} aria-label="סגירה" className="flex h-11 w-11 items-center justify-center text-white">
          <X className="h-6 w-6" strokeWidth={2} />
        </button>
        {title && <p className="min-w-0 flex-1 truncate text-body font-semibold text-white">{title}</p>}
      </div>
      <div className="flex flex-1 items-center justify-center">
        <BunnyEmbed videoId={videoId} userId={userId} title={title} onEnded={onEnded} />
      </div>
    </div>
  );
}

/**
 * An exercise's short square video (the Bunny collection "Exercise"): plays by itself, muted,
 * in a loop, like a GIF. `controls` shows the player's bar (for the full-screen view).
 */
export function BunnyLoop({ videoId, title, controls = false, className }: {
  videoId: string;
  title?: string;
  controls?: boolean;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setError(false);
    signedPlayerUrl(videoId).then((link) => {
      if (cancelled) return;
      if (!link) return setError(true);
      const sep = link.url.includes('?') ? '&' : '?';
      setSrc(`${link.url}${sep}autoplay=true&muted=true&loop=true&preload=true&responsive=true${controls ? '' : '&controls=false'}`);
    });
    return () => {
      cancelled = true;
    };
  }, [videoId, controls]);

  return (
    <div className={`relative aspect-square w-full overflow-hidden rounded-xl bg-black ${className ?? ''}`}>
      {error ? (
        <p className="absolute inset-0 flex items-center justify-center px-4 text-center text-label text-white/70">הסרטון לא נטען</p>
      ) : src ? (
        <iframe
          src={src}
          title={title ?? 'סרטון התרגיל'}
          className={`absolute inset-0 h-full w-full border-0 ${controls ? '' : 'pointer-events-none'}`}
          allow="autoplay; encrypted-media; fullscreen"
          // Same as BunnyEmbed: Android's WebView referrer is turned away by Bunny.
          referrerPolicy="no-referrer"
        />
      ) : (
        <Loader2 className="absolute inset-0 m-auto h-7 w-7 animate-spin text-white/60" aria-label="טוען" />
      )}
    </div>
  );
}
