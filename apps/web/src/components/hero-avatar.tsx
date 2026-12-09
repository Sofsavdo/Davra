export const RANK_CODES = ['bronze', 'silver', 'gold', 'diamond', 'boss', 'emperor'] as const;
export type RankCode = (typeof RANK_CODES)[number];

/**
 * The profile hero: one character per XP rank (bronze ... emperor). Art lives in
 * `public/heroes/<rank>.svg` (drawn in Figma, cropped to one 6:7 frame, no background), so
 * replacing a hero is replacing one file. The rank colour tile behind it is plain CSS.
 * `round` makes a circular, square-cropped head shot for small chips.
 */
export function HeroAvatar({
  rank,
  size = 120,
  label,
  round = false,
}: {
  rank: RankCode;
  size?: number;
  label?: string;
  round?: boolean;
}) {
  const height = round ? size : Math.round((size * 280) / 240);
  return (
    <span
      className={round ? 'hero-tile round' : 'hero-tile'}
      data-rank={rank}
      style={{ width: size, height }}
    >
      <img
        src={`/heroes/${rank}.svg`}
        width={size}
        height={height}
        alt={label ?? ''}
        aria-hidden={label ? undefined : true}
        loading="lazy"
        decoding="async"
        data-testid="hero-avatar"
        data-rank={rank}
      />
    </span>
  );
}
