import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'warn' | 'error';
export interface ToastAction {
  label: string;
  run: () => void;
}
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
  action?: ToastAction;
  key?: string;
}

let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();

export const useToasts = create<{ toasts: Toast[]; dismiss: (id: number) => void }>((set) => ({
  toasts: [],
  dismiss: (id) => {
    clearTimeout(timers.get(id));
    timers.delete(id);
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },
}));

export interface ToastOptions {
  /** A button on the toast, e.g. Undo. Running it dismisses the toast. */
  action?: ToastAction;
  /** A new toast with the same key replaces the old one (e.g. repeated undo messages). */
  key?: string;
}

/** Shows a message over the map for `ms` milliseconds (0: until dismissed). Returns its id. */
export function toast(message: string, kind: ToastKind = 'info', ms = 4500, opts: ToastOptions = {}): number {
  const id = nextId++;
  const { dismiss } = useToasts.getState();
  if (opts.key) for (const t of useToasts.getState().toasts) if (t.key === opts.key) dismiss(t.id);
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, kind, message, ...opts }] }));
  if (ms > 0) timers.set(id, setTimeout(() => useToasts.getState().dismiss(id), ms));
  return id;
}
