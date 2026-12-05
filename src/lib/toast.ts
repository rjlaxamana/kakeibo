export type ToastKind = 'info' | 'error';

export interface ToastMessage {
  text: string;
  kind: ToastKind;
}

type Listener = (msg: ToastMessage) => void;
const listeners = new Set<Listener>();

export function subscribeToast(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function showToast(text: string, kind: ToastKind = 'info'): void {
  for (const fn of listeners) {
    fn({ text, kind });
  }
}
