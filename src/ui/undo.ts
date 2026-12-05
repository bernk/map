import { useEffect } from 'react';
import { history } from '../model/store';
import type { Entry } from '../model/history';
import type { MapObject } from '../model/types';
import { toast } from './toasts';

/** Undo the latest edit and say what was undone. */
export function undo() {
  const entry = history.undo();
  if (entry) toast(`Undone: ${entry.label}`, 'info', 4000, { key: 'history', action: { label: 'Redo', run: redo } });
}

export function redo() {
  const entry = history.redo();
  if (entry) toast(`Redone: ${entry.label}`, 'info', 4000, { key: 'history', action: { label: 'Undo', run: undo } });
}

/**
 * Undo one particular edit from a toast's Undo button. If other edits have been made since, undoing
 * would undo those instead, so explain rather than guess.
 */
export function undoEntry(entry: Entry<MapObject> | undefined) {
  const top = history.useHistory.getState().undo.at(-1);
  if (!entry || top !== entry) {
    toast("Can't undo that from here: you've made other changes since. Use Undo to step back through them.", 'warn', 6000);
    return;
  }
  undo();
}

const editable = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Cmd/Ctrl-Z to undo; Shift-Cmd/Ctrl-Z or Ctrl-Y to redo. Text fields keep their own undo. */
export function useUndoShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || editable(e.target)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) undo();
      else if ((k === 'z' && e.shiftKey) || (k === 'y' && e.ctrlKey && !e.metaKey)) redo();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
