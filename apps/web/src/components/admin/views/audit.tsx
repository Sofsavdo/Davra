'use client';

import { useTranslations } from 'next-intl';
import { fmtDateTime } from '@/lib/admin';
import { useState } from 'react';
import { Pager, Table, useLoad, usePaged } from '../admin-hooks';
import { AdminError } from '../admin-error';

// audit

interface AuditRow {
  id: string;
  createdAt: string;
  kind: string;
  actorEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
}

export function Audit() {
  const t = useTranslations('admin.audit');
  const [kind, setKind] = useState<'audit' | 'security'>('audit');
  const { data, error } = useLoad<{ items: AuditRow[] }>(`/audit-logs?kind=${kind}&limit=100`);
  const { rows, pager } = usePaged(data?.items ?? []);
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <div className="admin-subtabs-bar">
        <button
          type="button"
          className={kind === 'audit' ? 'on' : ''}
          onClick={() => setKind('audit')}
        >
          {t('audit')}
        </button>
        <button
          type="button"
          className={kind === 'security' ? 'on' : ''}
          onClick={() => setKind('security')}
        >
          {t('security')}
        </button>
      </div>
      <AdminError error={error} />
      <Table head={[t('when'), t('actor'), t('action'), t('target')]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{fmtDateTime(r.createdAt)}</td>
            <td>{r.actorEmail ?? '—'}</td>
            <td>{r.action}</td>
            <td>{[r.targetType, r.targetId].filter(Boolean).join(' ')}</td>
          </tr>
        ))}
      </Table>
      <Pager {...pager} />
    </section>
  );
}
