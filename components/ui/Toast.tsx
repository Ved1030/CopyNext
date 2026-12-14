import { useState, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, CheckCircle, AlertTriangle, AlertCircle, Info } from 'lucide-react';
import { cn } from './primitives';

interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
  duration?: number;
}

interface ToastProps extends Toast {
  onClose: (id: string) => void;
}

function ToastItem({ id, message, type, duration = 4000, onClose }: ToastProps) {
  const icons = {
    success: <CheckCircle size={16} className="text-[var(--color-success)]" />,
    error: <AlertCircle size={16} className="text-[var(--color-danger)]" />,
    warning: <AlertTriangle size={16} className="text-[var(--color-warning)]" />,
    info: <Info size={16} className="text-[var(--color-accent)]" />,
  };

  useEffect(() => {
    const timer = setTimeout(() => onClose(id), duration);
    return () => clearTimeout(timer);
  }, [id, duration, onClose]);

  return (
    <div
      className={cn(
        'flex items-start gap-3 p-3 rounded-[var(--radius-lg)] border shadow-[var(--shadow-lg)]',
        'animate-slide-in-from-bottom',
        'min-w-[280px] max-w-[400px]',
        type === 'success' && 'bg-[var(--color-success-soft)] border-[var(--color-accent-border)] text-[var(--color-success)]',
        type === 'error' && 'bg-[var(--color-danger-soft)] border-[var(--color-danger)] text-[var(--color-danger)]',
        type === 'warning' && 'bg-[var(--color-warning-soft)] border-[var(--color-warning)] text-[var(--color-warning)]',
        type === 'info' && 'bg-[var(--color-accent-soft)] border-[var(--color-accent-border)] text-[var(--color-accent)]',
      )}
      role="alert"
      aria-live="polite"
    >
      {icons[type]}
      <div className="flex-1 min-w-0">
        <p className="text-sm">{message}</p>
      </div>
      <button
        onClick={() => onClose(id)}
        className={cn(
          'p-1 rounded-[var(--radius-md)] transition-colors shrink-0',
          'hover:bg-black/10 hover:text-current',
          type === 'success' && 'text-[var(--color-success)]',
          type === 'error' && 'text-[var(--color-danger)]',
          type === 'warning' && 'text-[var(--color-warning)]',
          type === 'info' && 'text-[var(--color-accent)]',
        )}
        aria-label="Dismiss"
      >
        <X size={14} />
      </button>
    </div>
  );
}

interface ToasterProps {
  toasts: Toast[];
  onClose: (id: string) => void;
}

function Toaster({ toasts, onClose }: ToasterProps) {
  if (toasts.length === 0) return null;

  return createPortal(
    <div
      className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none"
      style={{ maxWidth: '420px' }}
    >
      {toasts.map((toast) => (
        <div key={toast.id} className="pointer-events-auto">
          <ToastItem {...toast} onClose={onClose} />
        </div>
      ))}
    </div>,
    document.body
  );
}

interface UseToastReturn {
  toasts: Toast[];
  showToast: (message: string, type?: Toast['type'], duration?: number) => string;
  closeToast: (id: string) => void;
}

export function useToast(): UseToastReturn {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const showToast = useCallback((message: string, type: Toast['type'] = 'info', duration = 4000) => {
    const id = Math.random().toString(36).slice(2, 9);
    setToasts((prev) => [...prev, { id, message, type, duration }]);
    return id;
  }, []);

  const closeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return { toasts, showToast, closeToast };
}

export function ToasterProvider({ children }: { children: React.ReactNode }) {
  const { toasts, closeToast } = useToast();

  return (
    <>
      {children}
      <Toaster toasts={toasts} onClose={closeToast} />
    </>
  );
}

export { X, CheckCircle, AlertTriangle, AlertCircle, Info };