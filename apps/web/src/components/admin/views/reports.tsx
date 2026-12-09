'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { can } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { useLoad } from '../admin-hooks';

type Kind =
  | 'prizes'
  | 'ads'
  | 'finance'
  | 'moderation'
  | 'quality'
  | 'levels'
  | 'regions'
  | 'growth'
  | 'adimpact'
  | 'viral';
const KINDS: { id: Kind; permission: string }[] = [
  { id: 'prizes', permission: 'prizes.read' },
  { id: 'ads', permission: 'analytics.read' },
  { id: 'finance', permission: 'finance.read' },
  { id: 'moderation', permission: 'moderation.read' },
  { id: 'quality', permission: 'content.read' },
  { id: 'levels', permission: 'analytics.read' },
  { id: 'regions', permission: 'analytics.read' },
  { id: 'growth', permission: 'analytics.read' },
  { id: 'adimpact', permission: 'analytics.read' },
  { id: 'viral', permission: 'analytics.read' },
];
const DAY_OPTIONS = [7, 30, 90];
const COLORS = ['#2563eb', '#16a34a'];

interface ReportData {
  columns: { key: string; type: 'text' | 'int' | 'uzs' | 'pct' }[];
  rows: Record<string, string | number>[];
  totals: Record<string, number> | null;
  chart: { labels: string[]; series: { key: string; values: number[] }[] } | null;
}

const fmt = (v: number) => new Intl.NumberFormat('en-US').format(v).replace(/,/g, ' ');

/** Two-line chart as plain SVG: readable labels, no chart library, values under the mouse via <title>. */
function LineChart({
  data,
  label,
}: {
  data: NonNullable<ReportData['chart']>;
  label: (key: string) => string;
}) {
  const W = 640;
  const H = 180;
  const pad = 28;
  const max = Math.max(1, ...data.series.flatMap((s) => s.values));
  const step = data.labels.length > 1 ? (W - pad * 2) / (data.labels.length - 1) : 0;
  const y = (v: number) => H - pad - (v / max) * (H - pad * 2);
  return (
    <figure className="stack">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={data.series.map((s) => label(s.key)).join(', ')}
        style={{ width: '100%', height: 'auto' }}
      >
        <line x1={pad} y1={H - pad} x2={W - pad} y2={H - pad} stroke="currentColor" opacity={0.3} />
        <text x={4} y={pad} fontSize={11} fill="currentColor">
          {fmt(max)}
        </text>
        <text x={pad} y={H - 8} fontSize={11} fill="currentColor">
          {data.labels[0]?.slice(5)}
        </text>
        <text x={W - pad} y={H - 8} fontSize={11} fill="currentColor" textAnchor="end">
          {data.labels.at(-1)?.slice(5)}
        </text>
        {data.series.map((s, si) => (
          <g key={s.key}>
            <polyline
              fill="none"
              stroke={COLORS[si % COLORS.length]}
              strokeWidth={2}
              points={s.values.map((v, i) => `${pad + i * step},${y(v)}`).join(' ')}
            />
            {s.values.map((v, i) => (
              <circle key={i} cx={pad + i * step} cy={y(v)} r={3} fill={COLORS[si % COLORS.length]}>
                <title>{`${data.labels[i]}: ${label(s.key)} — ${fmt(v)}`}</title>
              </circle>
            ))}
          </g>
        ))}
      </svg>
      <figcaption className="row">
        {data.series.map((s, si) => (
          <span key={s.key}>
            <span
              aria-hidden="true"
              style={{
                display: 'inline-block',
                width: 10,
                height: 10,
                borderRadius: 2,
                marginRight: 6,
                background: COLORS[si % COLORS.length],
              }}
            />
            {label(s.key)}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** "Hisobotlar": prizes, advertising and finance in plain numbers, with a chart and Excel/CSV download. */
export function Reports() {
  const t = useTranslations('admin.reports');
  const locale = useLocale();
  const { me } = useAdmin();
  const allowed = KINDS.filter((k) => can(me, k.permission));
  const [kind, setKind] = useState<Kind>(allowed[0]?.id ?? 'ads');
  const [days, setDays] = useState(30);
  const { data, error } = useLoad<ReportData>(`/reports/${kind}?days=${days}`);
  const cell = (type: string, v: string | number | undefined, col: string) => {
    if (v === undefined || v === '') return '';
    if (typeof v === 'string') {
      const translated = ['format', 'status', 'reason', 'flag', 'source', 'group', 'step'];
      return translated.includes(col) && t.has(`values.${col}.${v}`) ? t(`values.${col}.${v}`) : v;
    }
    if (type === 'pct') return `${v}%`;
    return fmt(v);
  };
  const qs = `days=${days}&lang=${locale}`;
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <p className="hint">{t(`about.${kind}`)}</p>
      <div className="admin-subtabs-bar" role="tablist">
        {allowed.map((k) => (
          <button
            key={k.id}
            type="button"
            role="tab"
            aria-selected={k.id === kind}
            className={k.id === kind ? 'on' : ''}
            onClick={() => setKind(k.id)}
          >
            {t(`kinds.${k.id}`)}
          </button>
        ))}
      </div>
      <div className="admin-toolbar">
        <label className="admin-inline-field">
          {t('period')}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {DAY_OPTIONS.map((d) => (
              <option key={d} value={d}>
                {t('lastDays', { days: d })}
              </option>
            ))}
          </select>
        </label>
        <a className="link-button" href={`/api/v1/admin/reports/${kind}/export.xlsx?${qs}`}>
          {t('excel')}
        </a>
        <a className="link-button" href={`/api/v1/admin/reports/${kind}/export.csv?${qs}`}>
          {t('csv')}
        </a>
      </div>
      <AdminError error={error} />
      {data && (
        <>
          {kind === 'adimpact' && data.totals && (
            <p className="hint" data-testid="adimpact-verdict">
              {data.totals.enough
                ? t('adimpactGap', { gap: data.totals.returnRateGap ?? 0 })
                : t('adimpactTooFew')}
            </p>
          )}
          {data.chart && (
            <section className="card stack">
              <h3>{t(`chartTitle.${kind}`)}</h3>
              <LineChart data={data.chart} label={(k) => t(`series.${k}`)} />
            </section>
          )}
          {data.rows.length === 0 ? (
            <p className="hint">{t('empty')}</p>
          ) : (
            <div className="admin-table">
              <table>
                <thead>
                  <tr>
                    {data.columns.map((c) => (
                      <th key={c.key} className={c.type === 'text' ? undefined : 'num'}>
                        {t(`cols.${c.key}`)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r, i) => (
                    <tr key={i}>
                      {data.columns.map((c) => (
                        <td key={c.key} className={c.type === 'text' ? undefined : 'num'}>
                          {cell(c.type, r[c.key], c.key)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {data.totals && (
                    <tr>
                      {data.columns.map((c, i) => (
                        <td key={c.key} className={c.type === 'text' ? undefined : 'num'}>
                          <strong>
                            {i === 0
                              ? t('total')
                              : data.totals![c.key] === undefined
                                ? ''
                                : cell(c.type, data.totals![c.key], c.key)}
                          </strong>
                        </td>
                      ))}
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </section>
  );
}
