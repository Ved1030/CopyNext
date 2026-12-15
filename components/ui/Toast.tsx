import { useEffect, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import { cn } from './primitives';

type ToastType = 'success' | 'error' | 'warning' | 'info';
interface Toast { id: string; message: string; type: ToastType; duration?: number; }
interface ToastProps extends Toast { onClose: (id: string) => void; }

let toastState: Toast[] = [];
const listeners = new Set<() => void>();
function emit() { listeners.forEach((l) => l()); }
function subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener); }
function getSnapshot() { return toastState; }
function closeToast(id: string) { toastState = toastState.filter((t) => t.id !== id); emit(); }
function showToast(message: string, type: ToastType = 'info', duration = type === 'error' ? 5000 : 2800) {
  const id = Math.random().toString(36).slice(2, 9);
  toastState = [...toastState.filter((t) => t.message !== message || t.type !== type), { id, message, type, duration }];
  emit();
  return id;
}

function ToastItem({ id, message, type, duration = 3200, onClose }: ToastProps) {
  const icons = {
    success: <CheckCircle size={15} className="shrink-0 text-[var(--color-success)]" />,
    error: <AlertCircle size={15} className="shrink-0 text-[var(--color-danger)]" />,
    warning: <AlertTriangle size={15} className="shrink-0 text-[var(--color-warning)]" />,
    info: <Info size={15} className="shrink-0 text-[var(--color-accent)]" />,
  };
  useEffect(() => {
    if (!duration) return;
    const timer = setTimeout(() => onClose(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration, onClose]);
  return (
    <div className={cn('pointer-events-auto flex items-start gap-2.5 rounded-[10px] border px-3 py-2.5 shadow-[var(--shadow-md)] animate-slide-in-from-bottom',
      type === 'success' && 'bg-[var(--color-surface)] border-[var(--color-accent-border)] text-[var(--color-text)]',
      type === 'error' && 'bg-[var(--color-surface)] border-[var(--color-danger)]/30 text-[var(--color-text)]',
      type === 'warning' && 'bg-[var(--color-surface)] border-[var(--color-warning)]/30 text-[var(--color-text)]',
      type === 'info' && 'bg-[var(--color-surface)] border-[var(--color-border)] text-[var(--color-text)]',
    )} role={type === 'error' ? 'alert' : 'status'} aria-live="polite">
      {icons[type]}
      <p className="min-w-0 flex-1 text-[12px] leading-5 text-[var(--color-text)]">{message}</p>
      <button onClick={() => onClose(id)} className="shrink-0 rounded p-0.5 text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-elevated)] hover:text-[var(--color-text)]" aria-label="Dismiss"><X size={14} /></button>
    </div>
  );
}

export function Toaster() {
  const toasts = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (typeof document === 'undefined' || toasts.length === 0) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[120] flex flex-col items-stretch gap-2">
      {toasts.map((toast) => <ToastItem key={toast.id} {...toast} onClose={closeToast} />)}
    </div>,
    document.body,
  );
}

export function useToast() {
  return { showToast, closeToast };
}

// Back-compat no-op provider
export function ToasterProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

export { X, CheckCircle, AlertTriangle, AlertCircle, Info };