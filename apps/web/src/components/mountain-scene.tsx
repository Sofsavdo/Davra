'use client';

import { useTranslations } from 'next-intl';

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
      <svg viewBox="0 0 360 300" role="img" aria-hidden="true">
        <defs>
          <linearGradient id="mt-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--mt-sky-top)" />
            <stop offset="1" stopColor="var(--mt-sky-bottom)" />
          </linearGradient>
          <linearGradient id="mt-rock" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f4f6ff" />
            <stop offset="0.35" stopColor="#a9b4e8" />
            <stop offset="1" stopColor="#5b4be7" />
          </linearGradient>
        </defs>
        <rect width="360" height="300" fill="url(#mt-sky)" rx="20" />
        <circle cx="312" cy="48" r="16" fill="#fff6c8" opacity="0.9" />
        <path d="M0 268 L70 170 L125 236 L180 150 L360 268 Z" fill="#8f9be0" opacity="0.45" />
        <path
          d={`M180 ${TOP_Y} L${180 - (BASE_Y - TOP_Y) * SLOPE} ${BASE_Y} L${
            180 + (BASE_Y - TOP_Y) * SLOPE
          } ${BASE_Y} Z`}
          fill="url(#mt-rock)"
        />
        <path
          d={`M180 ${TOP_Y} L152 ${TOP_Y + 30} L168 ${TOP_Y + 24} L180 ${TOP_Y + 38} L192 ${TOP_Y + 24} L208 ${TOP_Y + 30} Z`}
          fill="#fff"
          opacity="0.95"
        />
        <rect y="268" width="360" height="32" fill="var(--mt-ground)" rx="0" />
      </svg>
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
