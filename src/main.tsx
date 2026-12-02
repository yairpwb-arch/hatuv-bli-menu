import { applyTextSize } from "./lib/textSize";
import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import "./index.css";

// Prevent text selection everywhere except in form inputs
document.addEventListener('selectstart', (e) => {
  const target = e.target as Element;
  if (!target.closest('input, textarea, select, [contenteditable]')) {
    e.preventDefault();
  }
});

// Prevent context menu (long-press callout) on non-input elements
document.addEventListener('contextmenu', (e) => {
  const target = e.target as Element;
  if (!target.closest('input, textarea, select, [contenteditable]')) {
    e.preventDefault();
  }
});

applyTextSize();

// An error before anything is drawn (outside the boundary): never leave a blank screen.
const showStartupError = (message: string) => {
  const root = document.getElementById("root");
  if (!root || root.childElementCount > 0) return;
  root.innerHTML =
    '<div dir="rtl" style="min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;background:#0E0E11;color:#fff;text-align:center;font-family:system-ui,-apple-system,Arial,sans-serif">' +
    '<h1 style="font-size:22px;margin:0">משהו השתבש בפתיחת האפליקציה</h1>' +
    '<p style="font-size:16px;color:#B8B8C0;margin:0;max-width:320px">סגרו את האפליקציה ופתחו שוב. אם זה חוזר, צלמו את המסך ושלחו לנו בוואטסאפ.</p>' +
    '<button onclick="location.reload()" style="width:100%;max-width:320px;min-height:52px;border-radius:14px;border:none;background:#FF8A2A;color:#111;font-size:17px;font-weight:700">נסו שוב</button>' +
    '<p dir="ltr" style="font-size:11px;color:#6E6E78;max-width:320px;word-break:break-word"></p></div>';
  const small = root.querySelector('p[dir="ltr"]');
  if (small) small.textContent = message.slice(0, 300);
};
window.addEventListener("error", (e) => setTimeout(() => showStartupError(String(e.message || e.error)), 3000));
window.addEventListener("unhandledrejection", (e) => setTimeout(() => showStartupError(String((e.reason as Error)?.message ?? e.reason)), 3000));

createRoot(document.getElementById("root")!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
