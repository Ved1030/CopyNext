export function BrandLogo({ size = 28, className = '' }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M8 6h16a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z" stroke="currentColor" stroke-width="1.5" fill="none" />
      <path d="M10 4h12a1 1 0 0 1 1 1v1a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" stroke="currentColor" stroke-width="1.5" fill="none" />
      <path d="M10 4v2M22 4v2" stroke="currentColor" stroke-width="1.5" fill="none" />
      <path d="M11 10h10M11 14h7M11 18h8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" fill="none" />
      <path d="M20 22l4-4-4-4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <path d="M16 26h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" fill="none" />
    </svg>
  );
}

export function BrandWordmark({ className = '' }: { className?: string }) {
  return (
    <span className={className}>
      <span className="font-semibold text-[var(--text)]">Clip</span><span className="font-semibold text-[var(--accent)]">Relay</span>
    </span>
  );
}

export function BrandMark({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <div className={`inline-flex items-center justify-center rounded-md bg-[var(--accent)] text-white ${className}`} style={{ width: size, height: size }}>
      <BrandLogo size={size * 0.6} />
    </div>
  );
}