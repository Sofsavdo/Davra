'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { can } from '@/lib/admin';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Collapsible, SubTabs, TotpHint } from '../admin-ui';

// staff, roles and permissions (TZ 8.1)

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

interface PermissionRow {
  code: string;
}

const permKey = (code: string) => code.replace('.', '_');

/** Permissions grouped by area (the part before the dot), in the order the server lists them. */
function groupPermissions(all: PermissionRow[]): [string, string[]][] {
  const groups = new Map<string, string[]>();
  for (const { code } of all) {
    const group = code.split('.')[0]!;
    groups.set(group, [...(groups.get(group) ?? []), code]);
  }
  return [...groups];
}

function PermissionPicker({
  all,
  value,
  onChange,
}: {
  all: PermissionRow[];
  value: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const t = useTranslations('admin.staff');
  const toggle = (code: string) => {
    const next = new Set(value);
    if (next.has(code)) next.delete(code);
    else next.add(code);
    onChange(next);
  };
  return (
    <div className="stack">
      {groupPermissions(all).map(([group, codes]) => (
        <fieldset key={group}>
          <legend>{t(`groups.${group}`)}</legend>
          {codes.map((code) => (
            <label key={code}>
              <input type="checkbox" checked={value.has(code)} onChange={() => toggle(code)} />{' '}
              {t(`perm.${permKey(code)}`)}
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}

function RolePicker({
  roles,
  value,
  onChange,
}: {
  roles: RoleRow[];
  value: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  return (
    <div className="row">
      {roles.map((r) => (
        <label key={r.id}>
          <input
            type="checkbox"
            checked={value.has(r.code)}
            onChange={() => {
              const next = new Set(value);
              if (next.has(r.code)) next.delete(r.code);
              else next.add(r.code);
              onChange(next);
            }}
          />{' '}
          {r.name}
        </label>
      ))}
    </div>
  );
}

export function Staff() {
  const t = useTranslations('admin.staff');
  const { me } = useAdmin();
  const admins = useLoad<StaffRow[]>('/admins');
  const roles = useLoad<RoleRow[]>('/roles');
  const permissions = useLoad<PermissionRow[]>('/permissions');
  const reloadAll = useCallback(() => {
    admins.reload();
    roles.reload();
  }, [admins, roles]);
  const { run, error, busy } = useAction(reloadAll);
  const writable = can(me, 'admins.write');
  const roleWritable = can(me, 'roles.write');

  const [editStaff, setEditStaff] = useState<{ id: string; roles: Set<string> } | null>(null);
  const [editRole, setEditRole] = useState<{ id: string; permissions: Set<string> } | null>(null);
  const [adding, setAdding] = useState({ email: '', displayName: '', password: '' });
  const [addRoles, setAddRoles] = useState<Set<string>>(new Set());
  const [newRole, setNewRole] = useState({ code: '', name: '' });
  const [newPerms, setNewPerms] = useState<Set<string>>(new Set());

  const staffPaged = usePaged(admins.data ?? [], 15);
  const rolesPaged = usePaged(roles.data ?? [], 10);
  // Sponsor cabinet roles belong to sponsor accounts, not to staff.
  const roleList = (roles.data ?? []).filter((r) => !r.code.startsWith('sponsor_'));

  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <AdminError error={admins.error ?? roles.error ?? permissions.error ?? error} />
      {(writable || roleWritable) && <TotpHint>{t('confirmNote')}</TotpHint>}

      <SubTabs
        tabs={[
          {
            id: 'staff',
            label: t('title'),
            badge: admins.data?.length,
            content: (
              <>
                <Table head={[t('email'), t('name'), t('roles'), t('status'), '2FA', '']}>
                  {staffPaged.rows.map((a) => (
                    <tr key={a.id}>
                      <td>{a.email}</td>
                      <td>{a.displayName}</td>
                      <td>
                        {editStaff?.id === a.id ? (
                          <div className="stack">
                            <RolePicker
                              roles={roleList}
                              value={editStaff.roles}
                              onChange={(next) => setEditStaff({ id: a.id, roles: next })}
                            />
                            <p className="hint">{t('rolesNote')}</p>
                            <div className="row">
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await run(
                                    'PUT',
                                    `/admins/${a.id}/roles`,
                                    { roleCodes: [...editStaff.roles] },
                                    true,
                                  );
                                  if (ok) setEditStaff(null);
                                }}
                              >
                                {t('saveRoles')}
                              </button>
                              <button
                                type="button"
                                className="link-button"
                                onClick={() => setEditStaff(null)}
                              >
                                {t('cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          a.roles.join(', ')
                        )}
                      </td>
                      <td>{a.status}</td>
                      <td>{a.totpEnabled ? '✓' : ''}</td>
                      <td>
                        {writable && a.id !== me.id ? (
                          <>
                            <button
                              className="link-button"
                              onClick={() => setEditStaff({ id: a.id, roles: new Set(a.roles) })}
                            >
                              {t('editRoles')}
                            </button>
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
                              onClick={() =>
                                run('POST', `/admins/${a.id}/reset-2fa`, undefined, true)
                              }
                            >
                              {t('reset2fa')}
                            </button>
                          </>
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pager {...staffPaged.pager} />

                {writable && (
                  <Collapsible label={t('addTitle')}>
                    <form
                      className="card stack"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await run(
                          'POST',
                          '/admins',
                          { ...adding, roleCodes: [...addRoles] },
                          true,
                        );
                        if (ok) {
                          setAdding({ email: '', displayName: '', password: '' });
                          setAddRoles(new Set());
                        }
                      }}
                    >
                      <label>
                        {t('email')}
                        <input
                          type="email"
                          required
                          value={adding.email}
                          onChange={(e) => setAdding({ ...adding, email: e.target.value })}
                        />
                      </label>
                      <label>
                        {t('name')}
                        <input
                          required
                          value={adding.displayName}
                          onChange={(e) => setAdding({ ...adding, displayName: e.target.value })}
                        />
                      </label>
                      <label>
                        {t('password')}
                        <input
                          type="password"
                          required
                          minLength={12}
                          autoComplete="new-password"
                          value={adding.password}
                          onChange={(e) => setAdding({ ...adding, password: e.target.value })}
                        />
                      </label>
                      <RolePicker roles={roleList} value={addRoles} onChange={setAddRoles} />
                      <button type="submit" disabled={addRoles.size === 0 || busy}>
                        {t('add')}
                      </button>
                    </form>
                  </Collapsible>
                )}
              </>
            ),
          },
          {
            id: 'roles',
            label: t('rolesTitle'),
            badge: roleList.length,
            content: (
              <>
                <Table head={[t('role'), t('count'), t('permissions'), '']}>
                  {rolesPaged.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {r.name} {r.isSystem ? '🔒' : ''}
                      </td>
                      <td>{r.admins}</td>
                      <td>
                        {editRole?.id === r.id ? (
                          <div className="stack">
                            <PermissionPicker
                              all={permissions.data ?? []}
                              value={editRole.permissions}
                              onChange={(next) => setEditRole({ id: r.id, permissions: next })}
                            />
                            <div className="row">
                              <button
                                type="button"
                                onClick={async () => {
                                  const ok = await run(
                                    'PUT',
                                    `/roles/${r.id}/permissions`,
                                    { permissions: [...editRole.permissions] },
                                    true,
                                  );
                                  if (ok) setEditRole(null);
                                }}
                              >
                                {t('savePerms')}
                              </button>
                              <button
                                type="button"
                                className="link-button"
                                onClick={() => setEditRole(null)}
                              >
                                {t('cancel')}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <details>
                            <summary>{t('permCount', { count: r.permissions.length })}</summary>
                            <ul>
                              {r.permissions.map((p) => (
                                <li key={p}>{t(`perm.${permKey(p)}`)}</li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td>
                        {roleWritable && r.code === 'super_admin' && (
                          <span className="hint">{t('locked')}</span>
                        )}
                        {roleWritable && r.code !== 'super_admin' && (
                          <>
                            <button
                              className="link-button"
                              onClick={() =>
                                setEditRole({ id: r.id, permissions: new Set(r.permissions) })
                              }
                            >
                              {t('editPerms')}
                            </button>
                            {!r.isSystem && r.admins === 0 && (
                              <button
                                className="link-button danger"
                                onClick={() => run('DELETE', `/roles/${r.id}`, undefined, true)}
                              >
                                {t('delete')}
                              </button>
                            )}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
                <Pager {...rolesPaged.pager} />

                {roleWritable && (
                  <Collapsible label={t('createRole')}>
                    <form
                      className="card stack"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const ok = await run(
                          'POST',
                          '/roles',
                          { ...newRole, permissions: [...newPerms] },
                          true,
                        );
                        if (ok) {
                          setNewRole({ code: '', name: '' });
                          setNewPerms(new Set());
                        }
                      }}
                    >
                      <label>
                        {t('roleCode')}
                        <input
                          required
                          pattern="[a-z][a-z0-9_]{2,47}"
                          value={newRole.code}
                          onChange={(e) => setNewRole({ ...newRole, code: e.target.value })}
                        />
                      </label>
                      <label>
                        {t('roleName')}
                        <input
                          required
                          value={newRole.name}
                          onChange={(e) => setNewRole({ ...newRole, name: e.target.value })}
                        />
                      </label>
                      <PermissionPicker
                        all={permissions.data ?? []}
                        value={newPerms}
                        onChange={setNewPerms}
                      />
                      <button type="submit" disabled={busy}>
                        {t('create')}
                      </button>
                    </form>
                  </Collapsible>
                )}
              </>
            ),
          },
        ]}
      />
    </section>
  );
}
