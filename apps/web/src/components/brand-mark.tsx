/** The Davra mark: a ring ("davra" = circle) with a summit inside it. */
export function BrandMark({ size = 30, id = 'bm' }: { size?: number; id?: string }) {
  // ids must be unique per page: a gradient inside a hidden copy (display:none) would not paint
  const g = `${id}-g`;
  return (
    <svg className="brand-mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={g} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffb547" />
          <stop offset="0.5" stopColor="#ff6b8b" />
          <stop offset="1" stopColor="#8b6bff" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="13" fill="none" stroke={`url(#${g})`} strokeWidth="4" />
      <path d="M8.5 22l5-7.5 3 4 2.5-3 4.5 6.5z" fill={`url(#${g})`} />
    </svg>
  );
}
