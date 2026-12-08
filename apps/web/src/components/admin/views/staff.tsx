'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { can } from '@/lib/admin';
import { Table, useAction, useLoad } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';

// staff

interface StaffRow {
  id: string;
  email: string;
  displayName: string;
  status: string;
  totpEnabled: boolean;
  roles: string[];
}

interface RoleRow {
  id: string;
  code: string;
  name: string;
  isSystem: boolean;
  admins: number;
  permissions: string[];
}

export function Staff() {
  const t = useTranslations('admin.staff');
  const { me } = useAdmin();
  const admins = useLoad<StaffRow[]>('/admins');
  const roles = useLoad<RoleRow[]>('/roles');
  const reloadAll = useCallback(() => {
    admins.reload();
    roles.reload();
  }, [admins, roles]);
  const { run, error } = useAction(reloadAll);
  const writable = can(me, 'admins.write');

  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <AdminError error={admins.error ?? roles.error ?? error} />
      <Table head={[t('email'), t('name'), t('roles'), t('status'), '2FA', '']}>
        {(admins.data ?? []).map((a) => (
          <tr key={a.id}>
            <td>{a.email}</td>
            <td>{a.displayName}</td>
            <td>{a.roles.join(', ')}</td>
            <td>{a.status}</td>
            <td>{a.totpEnabled ? '✓' : ''}</td>
            <td>
              {writable && a.id !== me.id ? (
                <>
                  <button
                    className="link-button"
                    onClick={() =>
                      run(
                        'PUT',
                        `/admins/${a.id}/status`,
                        { status: a.status === 'active' ? 'disabled' : 'active' },
                        true,
                      )
                    }
                  >
                    {a.status === 'active' ? t('disable') : t('enable')}
                  </button>
                  <button
                    className="link-button danger"
                    onClick={() => run('POST', `/admins/${a.id}/reset-2fa`, undefined, true)}
                  >
                    {t('reset2fa')}
                  </button>
                </>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
      <h3>{t('rolesTitle')}</h3>
      <Table head={[t('role'), t('count'), t('permissions')]}>
        {(roles.data ?? []).map((r) => (
          <tr key={r.id}>
            <td>
              {r.name} {r.isSystem ? '🔒' : ''}
            </td>
            <td>{r.admins}</td>
            <td>{r.permissions.join(', ')}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}
