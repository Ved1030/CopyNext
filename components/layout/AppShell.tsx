import { cn } from '../ui/primitives';

interface AppShellProps {
  children: React.ReactNode;
  className?: string;
}

export function AppShell({ children, className }: AppShellProps) {
  return (
    <div
      className={cn(
        'h-full min-h-screen max-h-screen bg-[var(--color-bg)] text-[var(--color-text)] flex flex-col',
        className,
      )}
    >
      {children}
    </div>
  );
}