export const RANK_CODES = ['bronze', 'silver', 'gold', 'diamond', 'boss', 'emperor'] as const;
export type RankCode = (typeof RANK_CODES)[number];

/**
 * The profile hero: one character per XP rank (bronze ... emperor). Art lives in
 * `public/heroes/<rank>.svg`, so replacing a hero is replacing one file.
 */
export function HeroAvatar({
  rank,
  size = 120,
  label,
}: {
  rank: RankCode;
  size?: number;
  label?: string;
}) {
  return (
    <img
      src={`/heroes/${rank}.svg`}
      width={size}
      height={Math.round((size * 280) / 240)}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      data-testid="hero-avatar"
      data-rank={rank}
    />
  );
}
