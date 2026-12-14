import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn } from './primitives';
import type { ReactElement, RefObject, ComponentPropsWithoutRef } from 'react';

interface DropdownProps {
  trigger: ReactElement<ComponentPropsWithoutRef<'button'>>;
  children: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  align?: 'start' | 'center' | 'end';
  side?: 'top' | 'bottom';
  sideOffset?: number;
  collisionPadding?: number;
}

export function Dropdown({
  trigger,
  children,
  open: controlledOpen,
  onOpenChange,
  align = 'start',
  side = 'bottom',
  sideOffset = 4,
  collisionPadding = 8,
}: DropdownProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; width: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const setOpen = (value: boolean) => {
    if (isControlled) onOpenChange?.(value);
    else setUncontrolledOpen(value);
  };

  // Update trigger ref
  useEffect(() => {
    if (trigger && 'ref' in trigger.props) {
      const triggerRefProp = trigger.props.ref as RefObject<HTMLButtonElement> | undefined;
      if (triggerRefProp && triggerRef.current) {
        triggerRefProp.current = triggerRef.current;
      }
    }
  }, [trigger]);

  // Calculate position
  useEffect(() => {
    if (!open || !triggerRef.current || !contentRef.current) {
      setPosition(null);
      return;
    }

    const triggerRect = triggerRef.current.getBoundingClientRect();
    const contentRect = contentRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let left = 0;
    let top = 0;

    // Horizontal alignment
    if (align === 'start') {
      left = triggerRect.left;
    } else if (align === 'center') {
      left = triggerRect.left + triggerRect.width / 2 - contentRect.width / 2;
    } else {
      left = triggerRect.right - contentRect.width;
    }

    // Clamp to viewport
    left = Math.max(collisionPadding, Math.min(left, viewportWidth - contentRect.width - collisionPadding));

    // Vertical position
    if (side === 'bottom') {
      top = triggerRect.bottom + sideOffset;
      // Check if we need to flip to top
      if (top + contentRect.height > viewportHeight - collisionPadding && triggerRect.top > contentRect.height + collisionPadding) {
        top = triggerRect.top - sideOffset - contentRect.height;
      }
    } else {
      top = triggerRect.top - sideOffset - contentRect.height;
      // Check if we need to flip to bottom
      if (top < collisionPadding && triggerRect.bottom + contentRect.height < viewportHeight - collisionPadding) {
        top = triggerRect.bottom + sideOffset;
      }
    }

    top = Math.max(collisionPadding, Math.min(top, viewportHeight - contentRect.height - collisionPadding));

    setPosition({ top, left, width: contentRect.width });
  }, [open, align, side, sideOffset, collisionPadding]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (triggerRef.current?.contains(e.target as Node)) return;
      if (contentRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Update trigger with ref
  const triggerWithRef = (
    <span ref={triggerRef}>{trigger}</span>
  );

  const content = open && position ? createPortal(
    <div
      ref={contentRef}
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        width: position.width,
        zIndex: 50,
      }}
      className={cn('animate-slide-in-from-top')}
      role="menu"
      aria-orientation="vertical"
    >
      <div
        className={cn(
          'bg-[var(--color-surface)] border border-[var(--color-border)] rounded-[var(--radius-lg)] shadow-[var(--shadow-lg)]',
          'overflow-hidden min-w-[200px] max-h-[320px]'
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  ) : null;

  return (
    <span className="inline-block" data-dropdown>
      {triggerWithRef}
      {content}
    </span>
  );
}

interface DropdownItemProps {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  destructive?: boolean;
  icon?: React.ReactNode;
  shortcut?: string;
}

export function DropdownItem({ children, onClick, disabled, className, destructive, icon, shortcut }: DropdownItemProps) {
  const handleClick = () => {
    if (!disabled && onClick) onClick();
  };

  return (
    <button
      onClick={handleClick}
      disabled={disabled}
      className={cn(
        'w-full flex items-center gap-2 px-3 py-2 text-left text-sm transition-colors',
        'hover:bg-[var(--color-surface-elevated)] focus:bg-[var(--color-surface-elevated)]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-inset',
        disabled && 'opacity-50 cursor-not-allowed',
        destructive && 'text-[var(--color-danger)] hover:bg-[var(--color-danger-soft)]',
        className,
      )}
      role="menuitem"
      aria-disabled={disabled}
    >
      {icon && <span className="shrink-0" style={{ width: 16, height: 16 }}>{icon}</span>}
      <span className="flex-1 truncate">{children}</span>
      {shortcut && <span className="text-xs text-[var(--color-text-secondary)] shrink-0">{shortcut}</span>}
    </button>
  );
}

interface DropdownSeparatorProps {
  className?: string;
}

export function DropdownSeparator({ className }: DropdownSeparatorProps) {
  return <div className={cn('h-px bg-[var(--color-border)] mx-1 my-0.5', className)} role="separator" />;
}

interface DropdownSectionProps {
  children: React.ReactNode;
  label?: string;
  className?: string;
}

export function DropdownSection({ children, label, className }: DropdownSectionProps) {
  return (
    <div className={cn('py-0.5', className)}>
      {label && <div className="px-3 py-1 text-xs font-medium text-[var(--color-text-secondary)] uppercase tracking-wide">{label}</div>}
      {children}
    </div>
  );
}