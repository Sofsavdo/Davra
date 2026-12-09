import { type ReactNode } from 'react';

export type HeroGender = 'male' | 'female';
export const RANK_CODES = ['bronze', 'silver', 'gold', 'diamond', 'boss', 'emperor'] as const;
export type RankCode = (typeof RANK_CODES)[number];

/** Ring and outfit colours per rank. */
const LOOK: Record<RankCode, { ring: string; bg: string; cloth: string; trim: string }> = {
  bronze: { ring: '#c98a4b', bg: '#3a2a1c', cloth: '#d99a58', trim: '#8a5a2b' },
  silver: { ring: '#c6ced8', bg: '#2b3038', cloth: '#9aa6b5', trim: '#e6ebf1' },
  gold: { ring: '#f0c24a', bg: '#3b3016', cloth: '#e0a928', trim: '#fff0b3' },
  diamond: { ring: '#58d0f2', bg: '#142f3b', cloth: '#2d9fcb', trim: '#c9f3ff' },
  boss: { ring: '#ff5d73', bg: '#2d1520', cloth: '#1d1b26', trim: '#ff5d73' },
  emperor: { ring: '#b98cff', bg: '#26163f', cloth: '#7a3fd1', trim: '#ffd35c' },
};

const SKIN = '#f2c7a0';
const HAIR = '#2b1d16';

/** The outfit drawn over the shoulders and chest, per rank (child -> young man -> ... -> emperor). */
function outfit(rank: RankCode): ReactNode {
  const { cloth, trim } = LOOK[rank];
  switch (rank) {
    case 'bronze': // plain t-shirt with a star: a kid starting out
      return (
        <>
          <path d="M26 140 C26 106 40 96 60 96 C80 96 94 106 94 140 Z" fill={cloth} />
          <path d="M50 96 Q60 106 70 96" fill="none" stroke={trim} strokeWidth="3" />
          <path d="M60 110 l3 7 7 .5-5.5 4.5 2 7-6.5-4-6.5 4 2-7-5.5-4.5 7-.5z" fill={trim} />
        </>
      );
    case 'silver': // hoodie
      return (
        <>
          <path d="M22 140 C22 104 38 94 60 94 C82 94 98 104 98 140 Z" fill={cloth} />
          <path d="M42 96 Q60 120 78 96 Q60 108 42 96Z" fill={trim} />
          <path d="M56 108 v14 M64 108 v14" stroke={trim} strokeWidth="2.5" strokeLinecap="round" />
        </>
      );
    case 'gold': // jacket with a medal
      return (
        <>
          <path d="M20 140 C20 102 38 92 60 92 C82 92 100 102 100 140 Z" fill={cloth} />
          <path d="M60 92 L60 140" stroke={trim} strokeWidth="2.5" />
          <path d="M44 92 L60 112 L48 94Z M76 92 L60 112 L72 94Z" fill={trim} />
          <circle cx="78" cy="116" r="6" fill="#fff" stroke="#b8860b" strokeWidth="2" />
        </>
      );
    case 'diamond': // sharp suit with a diamond pin
      return (
        <>
          <path d="M18 140 C18 100 38 90 60 90 C82 90 102 100 102 140 Z" fill={cloth} />
          <path d="M50 90 L60 124 L70 90Z" fill="#fff" />
          <path d="M40 90 L56 126 L44 98Z M80 90 L64 126 L76 98Z" fill={trim} opacity=".85" />
          <path d="M80 108 l5 -5 5 5 -5 8z" fill="#fff" stroke="#58d0f2" strokeWidth="1.5" />
        </>
      );
    case 'boss': // black suit, white shirt, red tie
      return (
        <>
          <path d="M16 140 C16 98 38 88 60 88 C82 88 104 98 104 140 Z" fill={cloth} />
          <path d="M48 88 L60 128 L72 88Z" fill="#f4f4f8" />
          <path d="M57 98 h6 l3 26 -6 5 -6 -5z" fill={trim} />
          <path d="M40 88 L58 130 L42 100Z M80 88 L62 130 L78 100Z" fill="#0f0e15" />
        </>
      );
    case 'emperor': // royal robe with fur trim and gold clasp
      return (
        <>
          <path d="M12 140 C12 96 36 86 60 86 C84 86 108 96 108 140 Z" fill={cloth} />
          <path d="M30 94 Q60 118 90 94 L94 106 Q60 132 26 106Z" fill="#f4f1ff" />
          <circle cx="60" cy="116" r="6" fill={trim} stroke="#b8860b" strokeWidth="2" />
        </>
      );
  }
}

function headgear(rank: RankCode, gender: HeroGender): ReactNode {
  if (rank === 'emperor') {
    return (
      <path
        d="M40 30 L44 12 L52 24 L60 8 L68 24 L76 12 L80 30 Z"
        fill="#ffd35c"
        stroke="#b8860b"
        strokeWidth="2"
      />
    );
  }
  if (rank === 'bronze' && gender === 'male') {
    return <path d="M36 34 Q60 6 84 34 L84 38 L36 38Z" fill="#d99a58" />; // cap
  }
  return null;
}

function hair(rank: RankCode, gender: HeroGender): ReactNode {
  if (gender === 'female') {
    return (
      <>
        {/* long hair behind the head; a bun for the boss */}
        {rank === 'boss' ? (
          <circle cx="60" cy="22" r="10" fill={HAIR} />
        ) : (
          <path d="M34 50 C30 90 38 100 44 98 L76 98 C82 100 90 90 86 50Z" fill={HAIR} />
        )}
      </>
    );
  }
  return null;
}

function hairFront(rank: RankCode, gender: HeroGender): ReactNode {
  if (rank === 'bronze' && gender === 'male') return null; // the cap covers it
  if (gender === 'female') {
    return <path d="M36 46 C38 24 82 24 84 46 C74 38 52 34 36 46Z" fill={HAIR} />;
  }
  return <path d="M37 46 C36 26 84 26 83 46 C76 40 62 36 54 38 C46 38 40 42 37 46Z" fill={HAIR} />;
}

/**
 * The profile hero (male or female). The outfit follows the XP rank: bronze is a kid, silver a young
 * person in a hoodie, then jacket, sharp suit, boss and emperor. Vector art, no images to load.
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
  const look = LOOK[rank];
  const kid = rank === 'bronze';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 140"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      data-testid="hero-avatar"
      data-rank={rank}
      data-gender={gender}
    >
      <defs>
        <clipPath id={`hero-clip-${rank}`}>
          <rect x="0" y="0" width="120" height="140" rx="26" />
        </clipPath>
      </defs>
      <g clipPath={`url(#hero-clip-${rank})`}>
        <rect width="120" height="140" fill={look.bg} />
        <circle cx="60" cy="70" r="54" fill={look.ring} opacity=".18" />
        {rank === 'emperor' && <path d="M8 140 L22 80 L60 100 L98 80 L112 140Z" fill="#5a2aa8" />}
        {/* a kid is drawn smaller: the body sinks and the head grows relatively */}
        <g transform={kid ? 'translate(60 140) scale(.9) translate(-60 -140)' : undefined}>
          {hair(rank, gender)}
          {outfit(rank)}
          <rect x="52" y="68" width="16" height="16" rx="6" fill={SKIN} />
          <circle cx="60" cy={kid ? 52 : 50} r="24" fill={SKIN} />
          {hairFront(rank, gender)}
          {headgear(rank, gender)}
          <circle cx="51" cy={kid ? 54 : 52} r="2.6" fill="#2b1d16" />
          <circle cx="69" cy={kid ? 54 : 52} r="2.6" fill="#2b1d16" />
          {rank === 'boss' && (
            <path
              d="M44 50 h14 v7 h-14z M62 50 h14 v7 h-14z M58 52 h4"
              fill="#0f0e15"
              stroke="#0f0e15"
              strokeWidth="2"
            />
          )}
          <path
            d={rank === 'boss' ? 'M52 64 Q60 68 68 64' : 'M51 62 Q60 70 69 62'}
            fill="none"
            stroke="#8a4b3a"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </g>
      </g>
      <rect
        x="1.5"
        y="1.5"
        width="117"
        height="137"
        rx="25"
        fill="none"
        stroke={look.ring}
        strokeWidth="3"
      />
    </svg>
  );
}
