import { Component, type ErrorInfo, type ReactNode } from 'react';

/**
 * The app's safety net. Without it, an error while a screen draws leaves the
 * trainee on a blank dark screen with nothing to do (a trainee reported exactly
 * that, 1.12.2026). Instead: what happened, "נסו שוב", and a fresh sign-in —
 * plus the error's text in small print, so a screenshot tells us what broke.
 * Plain styles only: the app's own styles may be what failed to load.
 */
interface State {
  error: Error | null;
}

const RELOAD_KEY = 'errorBoundaryReloadedAt';

export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[app] crashed while drawing:', error, info.componentStack);
    // A part of the app that failed to load (after an update, a weak connection):
    // reload once by itself, before showing anything.
    const chunk = /Loading chunk|dynamically imported module|Importing a module script failed/i.test(String(error?.message));
    if (chunk) {
      try {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (Date.now() - last > 60_000) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        /* nothing to keep */
      }
    }
  }

  private retry = () => {
    window.location.href = '/';
  };

  /** Signs out (only this phone's saved sign-in) and starts over. */
  private freshStart = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('sb-') || k.includes('supabase'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* nothing to clear */
    }
    window.location.href = '/';
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const btn = {
      width: '100%', maxWidth: 320, minHeight: 52, borderRadius: 14, fontSize: 17, fontWeight: 700,
      border: 'none', cursor: 'pointer', fontFamily: 'inherit',
    } as const;
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
          gap: 14, padding: '24px', background: '#0E0E11', color: '#fff', textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
        }}
      >
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>משהו השתבש בפתיחת האפליקציה</h1>
        <p style={{ fontSize: 16, color: '#B8B8C0', margin: 0, maxWidth: 320 }}>
          נסו שוב. אם זה חוזר, צלמו את המסך הזה ושלחו לנו בוואטסאפ, ונטפל בזה.
        </p>
        <button type="button" onClick={this.retry} style={{ ...btn, background: '#FF8A2A', color: '#111', marginTop: 8 }}>
          נסו שוב
        </button>
        <button type="button" onClick={this.freshStart} style={{ ...btn, background: 'transparent', color: '#fff', border: '1px solid #3A3A42' }}>
          התנתקות וכניסה מחדש
        </button>
        <p dir="ltr" style={{ fontSize: 11, color: '#6E6E78', margin: '12px 0 0', maxWidth: 320, wordBreak: 'break-word' }}>
          {String(error?.message || error).slice(0, 300)}
        </p>
      </div>
    );
  }
}
