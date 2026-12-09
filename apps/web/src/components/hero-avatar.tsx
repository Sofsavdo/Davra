export type HeroGender = 'male' | 'female';
export const RANK_CODES = ['bronze', 'silver', 'gold', 'diamond', 'boss', 'emperor'] as const;
export type RankCode = (typeof RANK_CODES)[number];

/**
 * The profile hero (male or female). The outfit follows the XP rank: bronze is a kid, silver a young
 * person in a hoodie, then jacket, sharp suit, boss and emperor. Art lives in `public/heroes/<gender>-<rank>.svg`
 * (interim art; the Figma file "Davra Heroes" holds the AI-drawn replacements), so replacing a hero is replacing one file.
 */
export function HeroAvatar({
  gender,
  rank,
  size = 120,
  label,
}: {
  gender: HeroGender;
  rank: RankCode;
  size?: number;
  label?: string;
}) {
  return (
    <img
      src={`/heroes/${gender}-${rank}.svg`}
      width={size}
      height={Math.round((size * 280) / 240)}
      alt={label ?? ''}
      aria-hidden={label ? undefined : true}
      loading="lazy"
      decoding="async"
      data-testid="hero-avatar"
      data-rank={rank}
      data-gender={gender}
    />
  );
}
