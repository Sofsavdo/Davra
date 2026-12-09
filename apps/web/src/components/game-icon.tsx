import {
  Brain,
  BrainCircuit,
  Calculator,
  FlaskConical,
  Landmark,
  Gamepad2,
  Gift,
  Globe,
  Heart,
  ImagePlus,
  KeyRound,
  ListChecks,
  Mail,
  Map,
  Medal,
  Puzzle,
  ScrollText,
  Sparkles,
  Swords,
  Telescope,
  Timer,
  Trophy,
  Type,
  UserRound,
  UsersRound,
  Film,
  Zap,
  type LucideIcon,
} from 'lucide-react';

/** One visual identity per game/screen: a Lucide glyph on its own gradient (design system v2). */
export const GAME_LOOKS = {
  daily: { Icon: Zap, tone: 'sunrise' },
  blitz: { Icon: Timer, tone: 'ocean' },
  wordTop: { Icon: Type, tone: 'mint' },
  memory: { Icon: Brain, tone: 'grape' },
  iq: { Icon: BrainCircuit, tone: 'night' },
  predictions: { Icon: Telescope, tone: 'night' },
  rooms: { Icon: UsersRound, tone: 'grape' },
  letters: { Icon: Mail, tone: 'rose' },
  cards: { Icon: ImagePlus, tone: 'sunrise' },
  regions: { Icon: Map, tone: 'mint' },
  progress: { Icon: Medal, tone: 'gold' },
  prizes: { Icon: Gift, tone: 'rose' },
  tasks: { Icon: ListChecks, tone: 'mint' },
  externalGames: { Icon: Gamepad2, tone: 'ocean' },
  biz: { Icon: Heart, tone: 'grape' },
  create: { Icon: Sparkles, tone: 'grape' },
  start: { Icon: UserRound, tone: 'mint' },
  recover: { Icon: KeyRound, tone: 'ocean' },
  legal: { Icon: ScrollText, tone: 'night' },
  recap: { Icon: Film, tone: 'sunrise' },
  duel: { Icon: Swords, tone: 'coral' },
  group: { Icon: UsersRound, tone: 'mint' },
  milestone: { Icon: Trophy, tone: 'gold' },
  general: { Icon: Globe, tone: 'ocean' },
  logic: { Icon: Puzzle, tone: 'grape' },
  math: { Icon: Calculator, tone: 'sunrise' },
  science: { Icon: FlaskConical, tone: 'mint' },
  uzbekistan: { Icon: Landmark, tone: 'gold' },
} satisfies Record<string, { Icon: LucideIcon; tone: string }>;

export type GameLook = keyof typeof GAME_LOOKS;

/** 3D illustrated icons (generated art in /public/art); looks without one keep the glyph tile. */
const ART: Partial<Record<GameLook, string>> = {
  daily: 'daily',
  blitz: 'blitz',
  wordTop: 'wordTop',
  memory: 'memory',
  predictions: 'predictions',
  rooms: 'rooms',
  letters: 'letters',
  cards: 'cards',
  regions: 'regions',
  progress: 'progress',
  prizes: 'prizes',
  externalGames: 'externalGames',
  biz: 'create',
  create: 'create',
  start: 'start',
  recap: 'recap',
  duel: 'duel',
  group: 'group',
  milestone: 'milestone',
};

export function artFor(look: GameLook): string | undefined {
  const name = ART[look];
  return name ? `/art/${name}.webp` : undefined;
}

/** A rounded square with the game's gradient and glyph. */
export function GameIcon({
  look,
  size = 'md',
}: {
  look: GameLook;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}) {
  const { Icon, tone } = GAME_LOOKS[look];
  const px = { sm: 18, md: 24, lg: 30, xl: 44 }[size];
  const art = artFor(look);
  if (art) {
    const box = { sm: 34, md: 48, lg: 58, xl: 84 }[size];
    // the tone stays behind the picture, so the tile has its colour before the image decodes
    return (
      <span className={`g-icon g-art g-${size} tone-${tone}`} aria-hidden="true">
        <img src={art} alt="" width={box} height={box} decoding="async" />
      </span>
    );
  }
  return (
    <span className={`g-icon g-${size} tone-${tone}`} aria-hidden="true">
      <Icon size={px} strokeWidth={2.2} />
    </span>
  );
}

/** Tiny flat flags drawn in SVG: emoji flags render as letters ("GB") on Windows. */
export function Flag({ code, size = 28 }: { code: 'uz' | 'ru' | 'en'; size?: number }) {
  const h = Math.round((size * 2) / 3);
  const common = {
    width: size,
    height: h,
    viewBox: '0 0 30 20',
    className: 'flag',
    'aria-hidden': true,
  };
  if (code === 'ru') {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#fff" />
        <rect y="6.67" width="30" height="6.67" fill="#1c57a7" />
        <rect y="13.33" width="30" height="6.67" fill="#d52b1e" />
      </svg>
    );
  }
  if (code === 'uz') {
    return (
      <svg {...common}>
        <rect width="30" height="20" fill="#fff" />
        <rect width="30" height="6.2" fill="#1eb5e8" />
        <rect y="13.8" width="30" height="6.2" fill="#1eb53a" />
        <rect y="6.2" width="30" height="0.6" fill="#ce1126" />
        <rect y="13.2" width="30" height="0.6" fill="#ce1126" />
        <circle cx="5" cy="3.1" r="2" fill="#fff" />
        <circle cx="5.8" cy="3.1" r="1.7" fill="#1eb5e8" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect width="30" height="20" fill="#012169" />
      <path d="M0 0 30 20M30 0 0 20" stroke="#fff" strokeWidth="4" />
      <path d="M0 0 30 20M30 0 0 20" stroke="#c8102e" strokeWidth="1.6" />
      <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="6" />
      <path d="M15 0v20M0 10h30" stroke="#c8102e" strokeWidth="3.4" />
    </svg>
  );
}
