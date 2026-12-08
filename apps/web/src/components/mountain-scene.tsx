'use client';

import { useTranslations } from 'next-intl';
import { BOX, FOOT_Y, layoutNames, SUMMIT_Y } from '@/lib/mountain-layout';

/** Four generated mountain scenes; each owner always gets the same one. */
const SCENES = [
  '/art/mountain-1.webp',
  '/art/mountain-2.webp',
  '/art/mountain-3.webp',
  '/art/mountain-4.webp',
];

/** 3D props that appear on the mountain, one per answer, from the foot to the summit. */
const PROPS = [
  'tent',
  'campfire',
  'pine',
  'apricot',
  'yurt',
  'teapot',
  'bridge',
  'goat',
  'crystal',
  'eagle',
  'star',
  'flag',
] as const;

export interface Climber {
  name: string;
  /** 0..1 — share of correct answers; the best-informed friend stands highest. */
  ratio: number;
  isMe?: boolean;
}

export function sceneFor(owner: string): string {
  let h = 0;
  for (const ch of owner) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SCENES[h % SCENES.length]!;
}

/** Props zig-zag up the winding path: left, right, left… and narrower near the summit. */
function propSpot(i: number, steps: number): { x: number; y: number } {
  const t = steps <= 0 ? 0 : i / steps;
  const y = FOOT_Y + 18 - t * (FOOT_Y + 18 - SUMMIT_Y - 14);
  const spread = (1 - t) * 92 + 18;
  const side = i % 2 === 0 ? -1 : 1;
  return { x: BOX.w / 2 + side * spread * (0.55 + 0.45 * ((i * 0.618) % 1)), y };
}

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

/**
 * The product's central picture (TZ 4.1): my mountain. Every answer adds a prop on the way up;
 * friends' names stand by how well they know me, the best at the top, never covering each other.
 */
export function MountainScene({
  owner,
  placed,
  total,
  climbers = [],
}: {
  owner: string;
  /** How many props are already on the mountain. */
  placed: number;
  total: number;
  climbers?: Climber[];
}) {
  const t = useTranslations('mountain');
  const count = Math.min(placed, PROPS.length);
  const steps = Math.max(1, Math.min(total, PROPS.length) - 1);
  const names = layoutNames(climbers);
  const topIndex = names.length > 1 ? names[0]!.index : -1;

  return (
    <figure className="mountain" data-testid="mountain" aria-label={t('label', { name: owner })}>
      <img className="mt-scene" src={sceneFor(owner)} alt="" width={720} height={600} />
      {PROPS.slice(0, count).map((prop, i) => {
        const { x, y } = propSpot(i, steps);
        return (
          <img
            key={prop}
            className={`mt-item${i === count - 1 ? ' fresh' : ''}`}
            src={`/art/props/${prop}.webp`}
            alt=""
            width={64}
            height={64}
            style={{ left: pct(x, BOX.w), top: pct(y, BOX.h) }}
          />
        );
      })}
      {names.map((n) => {
        const c = climbers[n.index]!;
        return (
          <span
            key={`${c.name}-${n.index}`}
            className={`mt-climber${c.isMe ? ' me' : ''}${n.index === topIndex ? ' top' : ''}`}
            style={{ left: pct(n.x, BOX.w), top: pct(n.y, BOX.h) }}
            title={c.name}
          >
            {n.label}
          </span>
        );
      })}
      <figcaption className="mt-banner">
        <strong>{t('title', { name: owner })}</strong>
        <span>{t('progress', { placed: count, total })}</span>
      </figcaption>
    </figure>
  );
}
