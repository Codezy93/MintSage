export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="16" fill="#007F5F" />
      <path d="M9 21c0-6 4-10 14-11-1 9-5 13-11 13-1.5 0-3-.7-3-2z" fill="#FFFF3F" />
      <path d="M10 22c3-3 6-5 10-8" stroke="#007F5F" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  )
}

export function Wordmark({ size = 30 }: { size?: number }) {
  return (
    <span className="flex min-h-11 items-center gap-2.5">
      <LogoMark size={size} />
      <span className="font-display text-xl font-bold tracking-[-0.01em]">MintSage</span>
    </span>
  )
}
