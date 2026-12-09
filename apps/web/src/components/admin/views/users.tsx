'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { can, fmtDateTime } from '@/lib/admin';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { TotpHint } from '../admin-ui';

const STATUS_TONE: Record<string, string> = {
  active: 'success',
  blocked: 'error',
  restricted: 'warning',
  suspicious: 'warning',
};

// users

interface UserRow {
  id: string;
  publicId: string;
  displayName: string;
  status: string;
  lang: string;
  isTelegramVerified: boolean;
}

export function Users() {
  const t = useTranslations('admin.users');
  const { me } = useAdmin();
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const { data, error, reload } = useLoad<UserRow[]>(`/users?q=${encodeURIComponent(applied)}`);
  const { run, error: actionError } = useAction(reload);
  const writable = can(me, 'users.write');
  const { rows, pager } = usePaged(data ?? []);

  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <form
        className="inline"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          setApplied(q);
        }}
      >
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t('search')}
          aria-label={t('search')}
        />
        <button className="button secondary">{t('find')}</button>
      </form>
      <AdminError error={error ?? actionError} />
      {writable ? <TotpHint>{t('blockHint')}</TotpHint> : null}
      <Table head={[t('name'), t('publicId'), t('status'), t('lang'), t('telegram'), '']}>
        {rows.map((u) => (
          <tr key={u.id}>
            <td>{u.displayName}</td>
            <td>{u.publicId}</td>
            <td>
              <span className={`chip ${STATUS_TONE[u.status] ?? 'muted'}`}>
                {t.has(`statuses.${u.status}`) ? t(`statuses.${u.status}`) : u.status}
              </span>
            </td>
            <td>{u.lang.toUpperCase()}</td>
            <td>{u.isTelegramVerified ? '✓' : ''}</td>
            <td>
              {writable ? (
                u.status === 'blocked' ? (
                  <button
                    className="link-button"
                    onClick={() =>
                      run('PUT', `/users/${u.id}/status`, { status: 'active', reason: 'unblock' })
                    }
                  >
                    {t('unblock')}
                  </button>
                ) : (
                  <button
                    className="link-button danger"
                    onClick={() =>
                      run(
                        'PUT',
                        `/users/${u.id}/status`,
                        { status: 'blocked', reason: 'admin panel' },
                        true,
                      )
                    }
                  >
                    {t('block')}
                  </button>
                )
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...pager} />
      {me.permissions.includes('users.data_requests') ? <DataRequests /> : null}
    </section>
  );
}

interface DataRequestRow {
  id: string;
  kind: string;
  status: string;
  createdAt: string;
  user?: { displayName: string; publicId: string } | null;
}

function DataRequests() {
  const t = useTranslations('admin.users');
  const { data, error, reload } = useLoad<DataRequestRow[]>('/data-requests?status=open');
  const { run, error: actionError } = useAction(reload);
  return (
    <div className="stack">
      <h3>{t('requests')}</h3>
      <AdminError error={error ?? actionError} />
      <Table head={[t('name'), t('kind'), t('created'), '']}>
        {(data ?? []).map((r) => (
          <tr key={r.id}>
            <td>{r.user?.displayName ?? '—'}</td>
            <td>{r.kind}</td>
            <td>{fmtDateTime(r.createdAt)}</td>
            <td>
              <button
                className="link-button"
                onClick={() =>
                  run('POST', `/data-requests/${r.id}/resolve`, { action: 'done' }, true)
                }
              >
                {t('resolve')}
              </button>
              <button
                className="link-button"
                onClick={() =>
                  run('POST', `/data-requests/${r.id}/resolve`, { action: 'rejected' })
                }
              >
                {t('reject')}
              </button>
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
