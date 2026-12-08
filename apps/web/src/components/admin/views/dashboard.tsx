'use client';

import { useTranslations } from 'next-intl';
import { useLoad } from '../admin-hooks';
import { AdminError } from '../admin-error';

// dashboard

function flatten(value: unknown, prefix = ''): [string, string][] {
  if (value === null || value === undefined) return [];
  if (typeof value !== 'object') return [[prefix, String(value)]];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    flatten(v, prefix ? `${prefix}.${k}` : k),
  );
}

export function Dashboard() {
  const t = useTranslations('admin.dashboard');
  const { data, error } = useLoad<unknown>('/dashboard');
  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <AdminError error={error} />
      <div className="admin-tiles">
        {flatten(data).map(([k, v]) => (
          <div className="admin-tile" key={k}>
            <span className="hint">{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
    </section>
  );
}
