import { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Edit, GripVertical, Trash2 } from 'lucide-react';

interface RowExercise {
  id: string;
  sets: number;
  reps_min: number;
  reps_max: number;
  rest_seconds: number;
  is_duration: boolean;
  exercises?: { name: string } | null;
}

function ExerciseEditForm({ pe, onSave, onCancel }: {
  pe: { sets: number; reps_min: number; reps_max: number; rest_seconds: number; is_duration: boolean };
  onSave: (u: { sets: number; reps_min: number; reps_max: number; rest_seconds: number; is_duration: boolean }) => void;
  onCancel: () => void;
}) {
  const [sets, setSets] = useState(String(pe.sets));
  const [repsMin, setRepsMin] = useState(String(pe.reps_min));
  const [repsMax, setRepsMax] = useState(String(pe.reps_max));
  const [rest, setRest] = useState(String(pe.rest_seconds));
  const [isDuration, setIsDuration] = useState(pe.is_duration);

  const handleSave = () => {
    const durSec = parseInt(repsMin) || 30;
    onSave({
      sets: parseInt(sets) || 3,
      reps_min: isDuration ? durSec : (parseInt(repsMin) || 8),
      reps_max: isDuration ? durSec : (parseInt(repsMax) || 12),
      rest_seconds: parseInt(rest) || 60,
      is_duration: isDuration,
    });
  };

  return (
    <div className="space-y-2 bg-muted/30 rounded-lg p-2">
      {/* Type toggle */}
      <div className="flex gap-1">
        <button type="button"
          onClick={() => setIsDuration(false)}
          className={`flex-1 h-10 text-sm rounded-md transition-colors ${!isDuration ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
          חזרות
        </button>
        <button type="button"
          onClick={() => setIsDuration(true)}
          className={`flex-1 h-10 text-sm rounded-md transition-colors ${isDuration ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
          שניות
        </button>
      </div>
      <div className={`grid gap-1.5 text-xs ${isDuration ? 'grid-cols-3' : 'grid-cols-4'}`}>
        {[
          { label: 'סטים', val: sets, set: setSets },
          ...(!isDuration ? [{ label: 'מינ׳', val: repsMin, set: setRepsMin }, { label: 'מקס׳', val: repsMax, set: setRepsMax }] : [{ label: 'שנ׳', val: repsMin, set: setRepsMin }]),
          { label: 'מנוחה', val: rest, set: setRest },
        ].map(f => (
          <div key={f.label} className="space-y-0.5">
            <label className="text-muted-foreground">{f.label}</label>
            <input type="number" inputMode="numeric" aria-label={f.label} className="w-full h-11 text-base text-center rounded-md border border-input bg-background px-1"
              value={f.val} onChange={e => f.set(e.target.value)} dir="ltr" />
          </div>
        ))}
      </div>
      <div className="flex gap-1.5">
        <button type="button" onClick={handleSave}
          className="flex-1 text-sm h-11 rounded-md bg-primary text-primary-foreground font-medium">
          שמור
        </button>
        <button type="button" onClick={onCancel}
          className="text-sm h-11 px-4 rounded-md border border-input text-muted-foreground">
          ביטול
        </button>
      </div>
    </div>
  );
}

// ── Sortable exercise row ─────────────────────────────────────────────────────

/** One exercise of a plan workout: name, then sets / reps / rest, and edit + delete a thumb can hit. */
export function SortableExerciseRow<T extends RowExercise>({ pe, editingExercise, setEditingExercise, onSave, onDelete }: {
  pe: T;
  editingExercise: T | null;
  setEditingExercise: (pe: T | null) => void;
  onSave: (u: { sets: number; reps_min: number; reps_max: number; rest_seconds: number; is_duration: boolean }) => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: pe.id });
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 };
  return (
    <div ref={setNodeRef} style={style} className="text-sm py-1.5 border-b border-border/50 last:border-0">
      {editingExercise?.id === pe.id ? (
        <ExerciseEditForm pe={pe} onSave={onSave} onCancel={() => setEditingExercise(null)} />
      ) : (
        <div className="flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 flex-1 min-w-0">
            <button
              {...attributes} {...listeners}
              style={{ touchAction: 'none' }}
              aria-label="שינוי סדר"
              className="flex h-10 w-7 items-center justify-center text-muted-foreground/60 hover:text-muted-foreground cursor-grab active:cursor-grabbing flex-shrink-0"
            >
              <GripVertical className="h-3.5 w-3.5" />
            </button>
            <div className="min-w-0 flex-1">
              <span className="block break-words font-medium">{pe.exercises?.name}</span>
              <span className="block text-muted-foreground text-xs">
                {pe.sets}×{pe.is_duration ? `${pe.reps_min}שנ'` : `${pe.reps_min}–${pe.reps_max}`} · מנוחה {pe.rest_seconds}שנ'
              </span>
            </div>
          </div>
          <div className="flex flex-shrink-0">
            <button type="button" onClick={() => setEditingExercise(pe)} aria-label={`עריכה: ${pe.exercises?.name ?? ''}`} className="flex h-10 w-10 items-center justify-center text-muted-foreground hover:text-foreground">
              <Edit className="h-4 w-4" />
            </button>
            <button type="button" onClick={onDelete} aria-label={`מחיקה: ${pe.exercises?.name ?? ''}`} className="flex h-10 w-10 items-center justify-center text-muted-foreground hover:text-destructive">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
