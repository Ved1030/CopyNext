import { cn } from '../ui/primitives';

interface BrandLogoProps {
  size?: number;
  className?: string;
  showBackground?: boolean;
}

export function BrandLogo({ size = 32, className, showBackground = true }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('flex-shrink-0', className)}
      aria-hidden="true"
      style={showBackground ? undefined : { background: 'transparent' }}
    >
      {showBackground && (
        <rect width="32" height="32" rx="8" fill="currentColor" />
      )}
      <path
        d="M8 6h16a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"
        stroke="white"
        strokeWidth="1.5"
        fill="none"
      />
      <path
        d="M10 4h12a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"
        stroke="white"
        strokeWidth="1.5"
        fill="none"
      />
      <path d="M10 4v2M22 4v2" stroke="white" strokeWidth="1.5" fill="none" />
      <path
        d="M11 10h10M11 14h7M11 18h8"
        stroke="white"
        strokeWidth="1.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M20 22l4-4-4-4"
        stroke="white"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <path d="M16 26h8" stroke="white" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}

export function BrandWordmark({ className }: { className?: string }) {
  return (
    <span className={cn('font-semibold leading-tight', className)}>
      <span className="text-[var(--color-text)]">Clip</span>
      <span className="text-[var(--color-accent)]">Relay</span>
    </span>
  );
}

export function BrandMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <div
      className={cn(
        'inline-flex items-center justify-center rounded-[var(--radius-lg)] bg-[var(--color-accent)] text-white',
        className,
      )}
      style={{ width: size, height: size }}
    >
      <BrandLogo size={size * 0.55} showBackground={false} />
    </div>
  );
}