'use client';

import { useTranslations } from 'next-intl';
import { MountainArt, variantFor } from './mountain-art';

/** Landmarks that appear on the mountain, one per answer, from the foot to the summit. */
const LANDMARKS = ['⛺', '🌲', '🏮', '🌉', '🐐', '🛖', '⛲', '🦅', '❄️', '🚩', '🌟', '🌈'];

export interface Climber {
  name: string;
  /** 0..1 — share of correct answers; the best-informed friend stands highest. */
  ratio: number;
  isMe?: boolean;
}

const TOP_Y = 84;
const BASE_Y = 268;
const SLOPE = 0.95;

/** Horizontal position on the slope at height `y`; lane -1..1 spreads items across the width. */
function slopeX(y: number, lane: number): number {
  const half = (y - TOP_Y) * SLOPE;
  return 180 + lane * half * 0.78;
}

/** Deterministic spread so neighbours do not overlap and the layout never jumps between renders. */
function lane(index: number): number {
  return ((index * 0.618033) % 1) * 2 - 1;
}

function initial(name: string): string {
  return Array.from(name.trim())[0]?.toUpperCase() ?? '?';
}

/**
 * The product's central picture (TZ 4.1): my mountain. Every answer adds a landmark; friends are
 * climbers placed by how well they know me, the best at the very top. Pure SVG, emoji art for now.
 */
export function MountainScene({
  owner,
  placed,
  total,
  climbers = [],
}: {
  owner: string;
  /** How many landmarks are already on the mountain. */
  placed: number;
  total: number;
  climbers?: Climber[];
}) {
  const t = useTranslations('mountain');
  const count = Math.min(placed, LANDMARKS.length);
  const steps = Math.max(1, Math.min(total, LANDMARKS.length) - 1);
  const shown = [...climbers].sort((a, b) => b.ratio - a.ratio).slice(0, 12);

  return (
    <figure className="mountain" data-testid="mountain" aria-label={t('label', { name: owner })}>
      <MountainArt variant={variantFor(owner)} />
      {LANDMARKS.slice(0, count).map((emoji, i) => {
        const y = BASE_Y - 8 - (i / steps) * (BASE_Y - TOP_Y - 70);
        const x = slopeX(y, lane(i + 3));
        return (
          <span
            key={emoji + i}
            className={`mt-item${i === count - 1 ? ' fresh' : ''}`}
            style={{ left: `${(x / 360) * 100}%`, top: `${(y / 300) * 100}%` }}
            aria-hidden="true"
          >
            {emoji}
          </span>
        );
      })}
      {shown.map((c, i) => {
        const y = BASE_Y - 10 - c.ratio * (BASE_Y - TOP_Y - 24);
        const x = slopeX(y, lane(i + 1) * 0.9);
        return (
          <span
            key={`${c.name}-${i}`}
            className={`mt-climber${c.isMe ? ' me' : ''}${i === 0 && shown.length > 1 ? ' top' : ''}`}
            style={{ left: `${(x / 360) * 100}%`, top: `${(y / 300) * 100}%` }}
            title={c.name}
          >
            <b>{initial(c.name)}</b>
            <em>{c.name.length > 9 ? `${c.name.slice(0, 8)}…` : c.name}</em>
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
