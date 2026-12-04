import { create } from 'zustand';

export type ToastKind = 'info' | 'success' | 'warn' | 'error';
interface Toast {
  id: number;
  kind: ToastKind;
  message: string;
}

let nextId = 1;
export const useToasts = create<{ toasts: Toast[]; dismiss: (id: number) => void }>((set) => ({
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

export function toast(message: string, kind: ToastKind = 'info', ms = 4500) {
  const id = nextId++;
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, kind, message }] }));
  setTimeout(() => useToasts.getState().dismiss(id), ms);
}
