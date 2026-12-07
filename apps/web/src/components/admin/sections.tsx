'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from 'react';
import { adminApi, can, type SectionId } from '@/lib/admin';
import { useAdmin } from './admin-context';
import { AdminError } from './admin-error';

/** Loads a GET endpoint; `reload` refetches after a mutation. */
function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (path === null) return;
    let cancelled = false;
    adminApi<T>('GET', path).then(
      (d) => {
        if (!cancelled) {
          setData(d);
          setError(null);
        }
      },
      (e) => !cancelled && setError(e),
    );
    return () => {
      cancelled = true;
    };
  }, [path, tick]);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { data, error, reload };
}

/** Runs a mutation, sending (and consuming) the header 2FA code when `critical`. */
function useAction(reload: () => void) {
  const { totp, takeTotp } = useAdmin();
  const [error, setError] = useState<unknown>(null);
  const run = useCallback(
    async (
      method: 'POST' | 'PUT' | 'DELETE',
      path: string,
      body?: unknown,
      critical = false,
    ): Promise<boolean> => {
      setError(null);
      try {
        await adminApi(method, path, body, critical ? totp : undefined);
        if (critical) takeTotp();
        reload();
        return true;
      } catch (e) {
        if (critical) takeTotp();
        setError(e);
        return false;
      }
    },
    [totp, takeTotp, reload],
  );
  return { run, error };
}

function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="admin-table">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function SectionView({ section }: { section: SectionId }) {
  switch (section) {
    case 'dashboard':
      return <Dashboard />;
    case 'users':
      return <Users />;
    case 'moderation':
      return <Moderation />;
    case 'content':
      return <Content />;
    case 'settings':
      return <Settings />;
    case 'staff':
      return <Staff />;
    case 'audit':
      return <Audit />;
  }
}

// ---------------------------------------------------------------- dashboard

function flatten(value: unknown, prefix = ''): [string, string][] {
  if (value === null || value === undefined) return [];
  if (typeof value !== 'object') return [[prefix, String(value)]];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) =>
    flatten(v, prefix ? `${prefix}.${k}` : k),
  );
}

function Dashboard() {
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

// ---------------------------------------------------------------- users

interface UserRow {
  id: string;
  publicId: string;
  displayName: string;
  status: string;
  lang: string;
  isTelegramVerified: boolean;
}

function Users() {
  const t = useTranslations('admin.users');
  const { me } = useAdmin();
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const { data, error, reload } = useLoad<UserRow[]>(`/users?q=${encodeURIComponent(applied)}`);
  const { run, error: actionError } = useAction(reload);
  const writable = can(me, 'users.write');

  return (
    <section className="stack">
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
      {writable ? <p className="hint">{t('blockHint')}</p> : null}
      <Table head={[t('name'), t('publicId'), t('status'), t('lang'), t('telegram'), '']}>
        {(data ?? []).map((u) => (
          <tr key={u.id}>
            <td>{u.displayName}</td>
            <td>{u.publicId}</td>
            <td>{u.status}</td>
            <td>{u.lang}</td>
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
            <td>{new Date(r.createdAt).toLocaleString()}</td>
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

// ---------------------------------------------------------------- moderation

interface QueueItem {
  id: string;
  body: string;
  risk: number;
  reports: number;
  author: { displayName: string; publicId: string } | null;
}

interface WordRow {
  id: string;
  term: string;
  kind: string;
  active: boolean;
}

function Moderation() {
  const t = useTranslations('admin.moderation');
  const { me } = useAdmin();
  const queue = useLoad<QueueItem[]>('/moderation/queue');
  const words = useLoad<WordRow[]>('/word-filters');
  const reloadAll = useCallback(() => {
    queue.reload();
    words.reload();
  }, [queue, words]);
  const { run, error } = useAction(reloadAll);
  const [term, setTerm] = useState('');
  const writable = can(me, 'moderation.write');

  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <AdminError error={queue.error ?? words.error ?? error} />
      <h3>{t('queue')}</h3>
      {(queue.data ?? []).length === 0 ? <p className="hint">{t('empty')}</p> : null}
      <ul className="list">
        {(queue.data ?? []).map((i) => (
          <li key={i.id} className="stack">
            <span>{i.body}</span>
            <span className="hint">
              {i.author?.displayName ?? '—'} · {t('reports', { count: i.reports })}
            </span>
            {writable ? (
              <span className="inline">
                <button
                  className="link-button"
                  onClick={() =>
                    run('POST', `/moderation/letters/${i.id}/decide`, {
                      decision: 'keep',
                      reason: 'reviewed',
                    })
                  }
                >
                  {t('keep')}
                </button>
                <button
                  className="link-button"
                  onClick={() =>
                    run('POST', `/moderation/letters/${i.id}/decide`, {
                      decision: 'hide',
                      reason: 'reviewed',
                    })
                  }
                >
                  {t('hide')}
                </button>
                <button
                  className="link-button danger"
                  onClick={() =>
                    run(
                      'POST',
                      `/moderation/letters/${i.id}/decide`,
                      { decision: 'block_author', reason: 'reviewed' },
                      true,
                    )
                  }
                >
                  {t('blockAuthor')}
                </button>
              </span>
            ) : null}
          </li>
        ))}
      </ul>

      <h3>{t('words')}</h3>
      {writable ? (
        <form
          className="inline"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('POST', '/word-filters', { term, kind: 'word' })) setTerm('');
          }}
        >
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            aria-label={t('term')}
            placeholder={t('term')}
            minLength={2}
            required
          />
          <button className="button secondary">{t('add')}</button>
        </form>
      ) : null}
      <Table head={[t('term'), t('kind'), t('active'), '']}>
        {(words.data ?? []).map((w) => (
          <tr key={w.id}>
            <td>{w.term}</td>
            <td>{w.kind}</td>
            <td>{w.active ? '✓' : ''}</td>
            <td>
              {writable ? (
                <>
                  <button
                    className="link-button"
                    onClick={() => run('PUT', `/word-filters/${w.id}`, { active: !w.active })}
                  >
                    {w.active ? t('disable') : t('enable')}
                  </button>
                  <button
                    className="link-button danger"
                    onClick={() => run('DELETE', `/word-filters/${w.id}`)}
                  >
                    {t('delete')}
                  </button>
                </>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// ---------------------------------------------------------------- content

interface GameRow {
  code: string;
  live: boolean;
  enabled: boolean;
  xpReward: number;
  attemptLimit: number;
  durationSec: number;
}

interface SeasonRow {
  id: string;
  code: string;
  startsAt: string;
  endsAt: string;
}

interface QuestionRow {
  id: string;
  lang: string;
  section: string;
  text: string;
  status: string;
}

function Content() {
  const t = useTranslations('admin.content');
  const { me } = useAdmin();
  const games = useLoad<GameRow[]>('/games');
  const seasons = useLoad<SeasonRow[]>('/seasons');
  const questions = useLoad<{ total: number; items: QuestionRow[] }>('/questions?limit=25');
  const reloadAll = useCallback(() => {
    games.reload();
    seasons.reload();
  }, [games, seasons]);
  const { run, error } = useAction(reloadAll);
  const writable = can(me, 'content.write');

  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <AdminError error={games.error ?? seasons.error ?? questions.error ?? error} />
      <h3>{t('games')}</h3>
      <Table head={[t('game'), t('live'), t('enabled'), 'XP', t('attempts'), '']}>
        {(games.data ?? []).map((g) => (
          <tr key={g.code}>
            <td>{g.code}</td>
            <td>{g.live ? '✓' : ''}</td>
            <td>{g.enabled ? '✓' : '✗'}</td>
            <td>{g.xpReward}</td>
            <td>{g.attemptLimit}</td>
            <td>
              {writable ? (
                <button
                  className="link-button"
                  onClick={() =>
                    run('PUT', `/games/${g.code}`, {
                      enabled: !g.enabled,
                      xpReward: g.xpReward,
                      attemptLimit: g.attemptLimit,
                      durationSec: g.durationSec,
                    })
                  }
                >
                  {g.enabled ? t('switchOff') : t('switchOn')}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>

      <h3>{t('seasons')}</h3>
      <Table head={[t('code'), t('starts'), t('ends')]}>
        {(seasons.data ?? []).map((s) => (
          <tr key={s.id}>
            <td>{s.code}</td>
            <td>{new Date(s.startsAt).toLocaleDateString()}</td>
            <td>{new Date(s.endsAt).toLocaleDateString()}</td>
          </tr>
        ))}
      </Table>

      <h3>{t('questions', { count: questions.data?.total ?? 0 })}</h3>
      <Table head={[t('lang'), t('section'), t('text'), t('status')]}>
        {(questions.data?.items ?? []).map((q) => (
          <tr key={q.id}>
            <td>{q.lang}</td>
            <td>{q.section}</td>
            <td>{q.text}</td>
            <td>{q.status}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// ---------------------------------------------------------------- settings

interface SettingRow {
  key: string;
  description: string;
  type: string;
  value: unknown;
  default: unknown;
}

interface TranslationRow {
  lang: string;
  key: string;
  value: string;
}

function Settings() {
  const t = useTranslations('admin.settings');
  const { me } = useAdmin();
  const settings = useLoad<SettingRow[]>('/settings');
  const translations = useLoad<TranslationRow[]>('/translations');
  const reloadAll = useCallback(() => {
    settings.reload();
    translations.reload();
  }, [settings, translations]);
  const { run, error } = useAction(reloadAll);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [tr, setTr] = useState({ lang: 'uz', key: '', value: '' });

  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <AdminError error={settings.error ?? translations.error ?? error} />
      <Table head={[t('key'), t('description'), t('value'), '']}>
        {(settings.data ?? []).map((s) => (
          <tr key={s.key}>
            <td>{s.key}</td>
            <td>{s.description}</td>
            <td>
              <input
                value={drafts[s.key] ?? String(s.value)}
                onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}
                aria-label={s.key}
                disabled={!can(me, 'settings.write')}
              />
            </td>
            <td>
              {can(me, 'settings.write') ? (
                <button
                  className="link-button"
                  onClick={() =>
                    run('PUT', `/settings/${s.key}`, {
                      value: s.type === 'number' ? Number(drafts[s.key] ?? s.value) : drafts[s.key],
                    })
                  }
                >
                  {t('save')}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>

      <h3>{t('translations')}</h3>
      {can(me, 'translations.write') ? (
        <form
          className="inline"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('PUT', '/translations', tr)) setTr({ ...tr, key: '', value: '' });
          }}
        >
          <select value={tr.lang} onChange={(e) => setTr({ ...tr, lang: e.target.value })}>
            <option value="uz">uz</option>
            <option value="ru">ru</option>
            <option value="en">en</option>
          </select>
          <input
            value={tr.key}
            onChange={(e) => setTr({ ...tr, key: e.target.value })}
            placeholder={t('key')}
            aria-label={t('key')}
            required
          />
          <input
            value={tr.value}
            onChange={(e) => setTr({ ...tr, value: e.target.value })}
            placeholder={t('value')}
            aria-label={t('value')}
            required
          />
          <button className="button secondary">{t('save')}</button>
        </form>
      ) : null}
      <Table head={['', t('key'), t('value'), '']}>
        {(translations.data ?? []).map((r) => (
          <tr key={`${r.lang}:${r.key}`}>
            <td>{r.lang}</td>
            <td>{r.key}</td>
            <td>{r.value}</td>
            <td>
              {can(me, 'translations.write') ? (
                <button
                  className="link-button danger"
                  onClick={() => run('DELETE', '/translations', { lang: r.lang, key: r.key })}
                >
                  {t('reset')}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// ---------------------------------------------------------------- staff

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

function Staff() {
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

// ---------------------------------------------------------------- audit

interface AuditRow {
  id: string;
  createdAt: string;
  kind: string;
  actorEmail: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
}

function Audit() {
  const t = useTranslations('admin.audit');
  const [kind, setKind] = useState<'audit' | 'security'>('audit');
  const { data, error } = useLoad<{ items: AuditRow[] }>(`/audit-logs?kind=${kind}&limit=100`);
  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <div className="inline">
        <button className={kind === 'audit' ? 'tab on' : 'tab'} onClick={() => setKind('audit')}>
          {t('audit')}
        </button>
        <button
          className={kind === 'security' ? 'tab on' : 'tab'}
          onClick={() => setKind('security')}
        >
          {t('security')}
        </button>
      </div>
      <AdminError error={error} />
      <Table head={[t('when'), t('actor'), t('action'), t('target')]}>
        {(data?.items ?? []).map((r) => (
          <tr key={r.id}>
            <td>{new Date(r.createdAt).toLocaleString()}</td>
            <td>{r.actorEmail ?? '—'}</td>
            <td>{r.action}</td>
            <td>{[r.targetType, r.targetId].filter(Boolean).join(' ')}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}
