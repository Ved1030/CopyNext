import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, TextareaHTMLAttributes } from 'react';

export function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger' | 'success';
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'icon';
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({
  className,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  children,
  ...props
}, ref) => {
  const isDisabled = disabled || loading;

  return (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-md)] border font-medium transition-colors',
        'disabled:opacity-50 disabled:pointer-events-none',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--color-bg)]',
        size === 'xs' && 'h-8 px-2.5 text-[11px]',
        size === 'sm' && 'h-8 px-3 text-[12px]',
        size === 'md' && 'h-[40px] px-4 text-[13px]',
        size === 'lg' && 'h-[42px] px-5 text-[13px] font-semibold',
        size === 'icon' && 'h-8 w-8 shrink-0 p-0',
        variant === 'primary' && 'bg-[var(--color-primary)] text-white border-[var(--color-primary)] hover:bg-[var(--color-primary-hover)] hover:border-[var(--color-primary-hover)]',
        variant === 'secondary' && 'bg-[var(--color-surface)] text-[var(--color-text)] border-[var(--color-border)] hover:bg-[var(--color-surface-elevated)]',
        variant === 'outline' && 'bg-transparent text-[var(--color-text)] border-[var(--color-border)] hover:bg-[var(--color-surface-elevated)]',
        variant === 'ghost' && 'bg-transparent text-[var(--color-text)] border-transparent hover:bg-[var(--color-surface-elevated)]',
        variant === 'danger' && 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] border-[var(--color-danger)]/20 hover:bg-[var(--color-danger)]/10',
        variant === 'success' && 'bg-[var(--color-primary)] text-white border-[var(--color-primary)] hover:bg-[var(--color-primary-hover)]',
        isDisabled && 'cursor-not-allowed',
        className,
      )}
      disabled={isDisabled}
      {...props}
    >
      {loading && (
        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
        </svg>
      )}
      {children}
    </button>
  );
});

Button.displayName = 'Button';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({
  className,
  ...props
}, ref) => (
  <input
    ref={ref}
    className={cn(
      'flex h-[40px] w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-[13px] leading-[1.5]',
      'placeholder:text-[var(--color-text-secondary)]',
      'focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent focus:outline-none',
      'disabled:opacity-50 disabled:cursor-not-allowed',
      'transition-colors duration-120',
      className,
    )}
    {...props}
  />
));

Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({
  className,
  ...props
}, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'flex w-full min-w-0 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2 text-[13px] leading-[1.5]',
      'placeholder:text-[var(--color-text-secondary)]',
      'focus:ring-2 focus:ring-[var(--color-accent)] focus:border-transparent focus:outline-none',
      'disabled:opacity-50 disabled:cursor-not-allowed',
      'transition-colors duration-120',
      'resize-y min-h-[72px]',
      className,
    )}
    {...props}
  />
));

Textarea.displayName = 'Textarea';

export interface BadgeProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'accent';
}

export function Badge({ children, className, variant = 'default' }: BadgeProps) {
  const variants = {
    default: 'bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] border-[var(--color-border)]',
    success: 'bg-[var(--color-success-soft)] text-[var(--color-success)] border-[var(--color-accent-border)]',
    warning: 'bg-[var(--color-warning-soft)] text-[var(--color-warning)] border-[var(--color-warning)]',
    danger: 'bg-[var(--color-danger-soft)] text-[var(--color-danger)] border-[var(--color-danger)]',
    accent: 'bg-[var(--color-accent-soft)] text-[var(--color-accent)] border-[var(--color-accent-border)]',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
        variants[variant],
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface CardProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'elevated';
}

export function Card({ children, className, variant = 'default' }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-[var(--radius-lg)]',
        variant === 'default' && 'border border-[var(--color-border)] bg-[var(--color-surface)]',
        variant === 'elevated' && 'bg-[var(--color-surface)] shadow-[var(--shadow-md)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface LabelProps {
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
}

export function Label({ children, className, htmlFor }: LabelProps) {
  return (
    <label className={cn('text-sm font-medium text-[var(--color-text)]', className)} htmlFor={htmlFor}>
      {children}
    </label>
  );
}

export interface SeparatorProps {
  className?: string;
  orientation?: 'horizontal' | 'vertical';
}

export function Separator({ className, orientation = 'horizontal' }: SeparatorProps) {
  return (
    <div
      className={cn(
        'bg-[var(--color-border)]',
        orientation === 'horizontal' ? 'h-px w-full' : 'w-px h-full',
        className,
      )}
      aria-hidden="true"
    />
  );
}
