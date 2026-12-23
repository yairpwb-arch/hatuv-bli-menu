import { useState } from 'react';
import { ChevronDown, Copy, Pencil, Trash2 } from 'lucide-react';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';

/**
 * Admin, the top of one workout's card. Built for a phone: the name gets its own line,
 * and opening the exercises, copying and deleting are always on screen.
 */
export function WorkoutDayHeader({
  number, name, onRename, active, onActive, unlocksWith, onUnlocksWith, exerciseCount, expanded, onToggle, onClone, onDelete,
}: {
  number: number;
  name: string;
  /** Saves a new name; false = not saved (the field stays open). */
  onRename: (name: string) => Promise<boolean>;
  active: boolean;
  onActive: (on: boolean) => void;
  /** Built ahead: when the trainee gets this workout (null = right away). */
  unlocksWith: string | null;
  onUnlocksWith: (v: string | null) => void;
  exerciseCount: number;
  expanded: boolean;
  onToggle: () => void;
  onClone: () => void;
  onDelete: () => void;
}) {
  const icon = 'flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors';
  const [draft, setDraft] = useState<string | null>(null); // null = not renaming
  const [saving, setSaving] = useState(false);
  const saveName = async () => {
    const next = draft?.trim();
    if (!next || saving) return;
    if (next === name) return setDraft(null);
    setSaving(true);
    const ok = await onRename(next);
    setSaving(false);
    if (ok) setDraft(null);
  };
  return (
    <div className="space-y-3 bg-card px-3 py-3">
      {draft !== null ? (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); saveName(); }}>
          <input
            autoFocus
            value={draft}
            maxLength={80}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="שם האימון"
            className="h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base font-semibold text-foreground"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving || !draft.trim()}
              className="h-11 flex-1 rounded-md bg-primary text-sm font-bold text-primary-foreground disabled:opacity-50"
            >
              {saving ? 'שומרים…' : 'שמירת השם'}
            </button>
            <button type="button" onClick={() => setDraft(null)} className="h-11 rounded-md border border-border px-4 text-sm text-muted-foreground">
              ביטול
            </button>
          </div>
        </form>
      ) : (
      <div className="flex items-start gap-2">
        <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
          {number}
        </span>
        <button
          type="button"
          onClick={() => setDraft(name)}
          aria-label={`שינוי שם: ${name}`}
          className="-my-2 flex min-h-10 min-w-0 flex-1 items-center gap-2 py-2 text-right"
        >
          <span className="min-w-0 break-words text-base font-semibold leading-6">{name}</span>
          <Pencil className="h-4 w-4 flex-shrink-0 text-primary" />
        </button>
        <label className="flex flex-shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          {active ? 'פעיל' : 'מושבת'}
          <Switch checked={active} onCheckedChange={onActive} aria-label={`${name}: פעיל`} />
        </label>
      </div>
      )}
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="flex-shrink-0">מתי נפתח ללקוח</span>
        <select
          value={unlocksWith ?? ''}
          onChange={(e) => onUnlocksWith(e.target.value || null)}
          className="h-10 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm text-foreground"
        >
          <option value="">נפתח מיד</option>
          <option value="workout_1">אחרי סרטון 5–6</option>
          <option value="workout_2">אחרי סרטון 9–10</option>
        </select>
      </label>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-md bg-primary px-2 text-sm font-bold text-primary-foreground"
        >
          <span className="truncate">{expanded ? 'סגירת התרגילים' : `עריכת האימון (${exerciseCount})`}</span>
          <ChevronDown className={cn('h-4 w-4 flex-shrink-0 transition-transform', expanded && 'rotate-180')} />
        </button>
        <button type="button" onClick={onClone} aria-label={`שכפול: ${name}`} title="שכפול האימון" className={cn(icon, 'hover:text-primary')}>
          <Copy className="h-4 w-4" />
        </button>
        <button type="button" onClick={onDelete} aria-label={`מחיקה: ${name}`} title="מחיקת האימון" className={cn(icon, 'hover:text-destructive')}>
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
