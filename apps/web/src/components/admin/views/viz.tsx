'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect } from 'react';
import './insights.css';

export const num = (v: number) => new Intl.NumberFormat('en-US').format(v).replace(/,/g, ' ');
export const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

/** Refetches on an interval while the tab is visible (live screens). */
export function useAutoReload(reload: () => void, ms: number) {
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, ms);
    return () => window.clearInterval(id);
  }, [reload, ms]);
}

export function PeriodPicker({
  days,
  setDays,
  options = [7, 14, 30, 90],
}: {
  days: number;
  setDays: (d: number) => void;
  options?: number[];
}) {
  const t = useTranslations('admin.insights');
  return (
    <div className="ins-period" role="group" aria-label={t('period')}>
      {options.map((d) => (
        <button
          key={d}
          type="button"
          className={d === days ? 'on' : ''}
          aria-pressed={d === days}
          onClick={() => setDays(d)}
        >
          {t('days', { days: d })}
        </button>
      ))}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  tone = 'accent',
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: 'accent' | 'mint' | 'amber' | 'coral';
}) {
  return (
    <div className={`ins-stat ins-t-${tone}`}>
      <span className="ins-stat-label">{label}</span>
      <strong className={/\p{L}{3,}/u.test(value) ? 'ins-stat-value word' : 'ins-stat-value'}>
        {value}
      </strong>
      {sub && <span className="ins-stat-sub">{sub}</span>}
    </div>
  );
}

export function Panel({
  title,
  hint,
  children,
  wide,
  testId,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  wide?: boolean;
  testId?: string;
}) {
  return (
    <section className={wide ? 'ins-panel wide' : 'ins-panel'} data-testid={testId}>
      <header>
        <h3>{title}</h3>
        {hint && <p className="hint">{hint}</p>}
      </header>
      {children}
    </section>
  );
}

/** Horizontal bars with share of the total; labels already translated. */
export function BarList({
  items,
  empty,
}: {
  items: { key: string; label: string; count: number }[];
  empty: string;
}) {
  if (items.length === 0) return <p className="hint">{empty}</p>;
  const total = items.reduce((a, i) => a + i.count, 0);
  const top = Math.max(...items.map((i) => i.count), 1);
  return (
    <ul className="ins-bars">
      {items.map((i) => (
        <li key={i.key}>
          <span className="ins-bar-label" title={i.label}>
            {i.label}
          </span>
          <span className="ins-bar-track">
            <span className="ins-bar-fill" style={{ width: `${(i.count / top) * 100}%` }} />
          </span>
          <strong>{num(i.count)}</strong>
          <span className="ins-bar-pct">{pct(total === 0 ? 0 : i.count / total)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Step funnel: each row is as wide as its share of the first step, with the step-to-step rate. */
export function Funnel({
  steps,
}: {
  steps: { key: string; label: string; count: number; fromPrev: number }[];
}) {
  const first = Math.max(steps[0]?.count ?? 0, 1);
  const widest = Math.max(...steps.map((s) => s.count), 1);
  const base = Math.max(first, widest);
  return (
    <ol className="ins-funnel">
      {steps.map((s, i) => (
        <li key={s.key}>
          <span className="ins-funnel-n">{i + 1}</span>
          <div className="ins-funnel-body">
            <div className="ins-funnel-head">
              <span>{s.label}</span>
              <strong>{num(s.count)}</strong>
            </div>
            <span className="ins-funnel-track">
              <span
                className="ins-funnel-fill"
                style={{ width: `${Math.max((s.count / base) * 100, s.count > 0 ? 2 : 0)}%` }}
              />
            </span>
          </div>
          {i > 0 && (
            <span
              className={`ins-rate ${s.fromPrev >= 0.5 ? 'good' : s.fromPrev >= 0.15 ? 'mid' : 'low'}`}
            >
              {pct(s.fromPrev)}
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/** Daily columns for up to two series (SVG, no chart library). */
export function DayColumns({
  rows,
  series,
}: {
  rows: { day: string; values: number[] }[];
  series: { label: string; tone: 'accent' | 'mint' | 'amber' | 'coral' }[];
}) {
  const W = 720;
  const H = 180;
  const pad = 22;
  const max = Math.max(1, ...rows.flatMap((r) => r.values));
  const slot = rows.length === 0 ? 0 : (W - pad) / rows.length;
  // A few days must not turn into giant blocks: columns are at most 22 units wide.
  const bw = Math.min(22, Math.max(2, (slot * 0.72) / series.length));
  const groupW = bw * series.length;
  const every = Math.ceil(rows.length / 10);
  return (
    <figure className="ins-chart">
      <figcaption className="ins-legend">
        {series.map((s) => (
          <span key={s.label} className={`ins-t-${s.tone}`}>
            <i aria-hidden="true" />
            {s.label}
          </span>
        ))}
        <span className="ins-legend-max">max {num(max)}</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H + 18}`}
        role="img"
        aria-label={series.map((s) => s.label).join(', ')}
      >
        {[0.25, 0.5, 0.75, 1].map((g) => (
          <line key={g} x1={pad} x2={W} y1={H - H * g} y2={H - H * g} className="ins-gridline" />
        ))}
        {rows.map((r, i) =>
          r.values.map((v, j) => {
            const h = (v / max) * (H - 8);
            return (
              <rect
                key={`${r.day}-${j}`}
                x={pad + i * slot + (slot - groupW) / 2 + j * bw}
                y={H - h}
                width={bw}
                height={h}
                rx={Math.min(3, bw / 2)}
                className={`ins-col ins-t-${series[j]?.tone ?? 'accent'}`}
              >
                <title>{`${r.day} · ${series[j]?.label}: ${v}`}</title>
              </rect>
            );
          }),
        )}
        {rows.map((r, i) =>
          i % every === 0 ? (
            <text key={r.day} x={pad + i * slot + slot / 2} y={H + 14} className="ins-axis">
              {r.day.slice(5)}
            </text>
          ) : null,
        )}
      </svg>
    </figure>
  );
}

/** A small inline bar for a rate inside a table cell. */
export function Meter({ value }: { value: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className="ins-meter">
      <span
        className={v >= 0.5 ? 'good' : v >= 0.15 ? 'mid' : 'low'}
        style={{ width: `${v * 100}%` }}
      />
      <em>{pct(v)}</em>
    </span>
  );
}

export const timeAgo = (iso: string) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
};
