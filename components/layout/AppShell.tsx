import { cn } from '../ui/primitives';

interface AppShellProps { children: React.ReactNode; className?: string; }

export function AppShell({ children, className }: AppShellProps) {
  return (
    <div className={cn('flex h-full min-h-full min-w-0 flex-col overflow-x-hidden bg-[var(--color-bg)] text-[var(--color-text)]', className)}>
      {children}
    </div>
  );
}
