export function Knife({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 60 240" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="blade" x1="0" x2="1">
          <stop offset="0" stopColor="#f4f4f5" />
          <stop offset="0.55" stopColor="#c9ccd1" />
          <stop offset="1" stopColor="#8b9098" />
        </linearGradient>
        <linearGradient id="handle" x1="0" x2="1">
          <stop offset="0" stopColor="#2a1610" />
          <stop offset="1" stopColor="#120806" />
        </linearGradient>
      </defs>
      <rect x="16" y="0" width="28" height="78" rx="10" fill="url(#handle)" />
      <circle cx="30" cy="20" r="3" fill="#c9ccd1" />
      <circle cx="30" cy="54" r="3" fill="#c9ccd1" />
      <rect x="12" y="76" width="36" height="10" rx="3" fill="#9aa0a8" />
      <path d="M14 86 H46 V200 L30 240 L14 200 Z" fill="url(#blade)" />
      <path d="M44 86 V200 L30 240" stroke="#ffffff" strokeOpacity="0.8" strokeWidth="1.5" fill="none" />
    </svg>
  )
}
