'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useCallback, useState } from 'react';
import { adminApi, can, type SectionId } from '@/lib/admin';
import { Table, useAction, useLoad } from './admin-hooks';
import {
  SponsorInvoices,
  SponsorNewOrder,
  SponsorOrders,
  SponsorOverview,
} from './sponsor-sections';
import { useAdmin } from './admin-context';
import { AdminError } from './admin-error';

export function SectionView({ section }: { section: SectionId }) {
  switch (section) {
    case 'overview':
      return <SponsorOverview />;
    case 'orders':
      return <SponsorOrders />;
    case 'newOrder':
      return <SponsorNewOrder />;
    case 'dashboard':
      return <Dashboard />;
    case 'users':
      return <Users />;
    case 'moderation':
      return <Moderation />;
    case 'content':
      return <Content />;
    case 'prizes':
      return <Prizes />;
    case 'finance':
      return <Finance />;
    case 'invoices':
      return <SponsorInvoices />;
    case 'broadcasts':
      return <Broadcasts />;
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

// ---------------------------------------------------------------- broadcasts (TZ 5.2, 8.2.7)

interface BroadcastRow {
  id: string;
  name: string;
  status: string;
  paid: boolean;
  scheduledAt: string | null;
}

interface BroadcastDetail extends BroadcastRow {
  report: {
    queued: number;
    pending: number;
    delivered: number;
    blocked: number;
    failed: number;
    skipped: number;
    clicked: number;
    optedOut: number;
    starsCost: number;
  };
}

const BROADCAST_LANGS = ['uz', 'ru', 'en'] as const;

function Broadcasts() {
  const t = useTranslations('admin.broadcasts');
  const { me } = useAdmin();
  const canWrite = can(me, 'broadcast.write');
  const { data, error, reload } = useLoad<{ items: BroadcastRow[] }>('/broadcasts');
  const { run, error: actionError } = useAction(reload);
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<BroadcastDetail>(open ? `/broadcasts/${open}` : null);

  const [name, setName] = useState('');
  const [texts, setTexts] = useState<Record<string, string>>({ uz: '', ru: '', en: '' });
  const [buttonText, setButtonText] = useState('');
  const [buttonUrl, setButtonUrl] = useState('');
  const [langs, setLangs] = useState<string[]>([]);
  const [activeDays, setActiveDays] = useState('');
  const [paid, setPaid] = useState(false);
  const [audience, setAudience] = useState<number | null>(null);
  const [formError, setFormError] = useState<unknown>(null);

  const segment = () => ({
    ...(langs.length ? { langs } : {}),
    ...(activeDays ? { activeDays: Number(activeDays) } : {}),
  });

  async function preview() {
    setFormError(null);
    try {
      const res = await adminApi<{ count: number }>('POST', '/broadcasts/audience', segment());
      setAudience(res.count);
    } catch (e) {
      setFormError(e);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    const content: Record<string, { text: string; buttonText?: string; buttonUrl?: string }> = {};
    for (const lang of BROADCAST_LANGS) {
      if (!texts[lang]) continue;
      content[lang] = {
        text: texts[lang],
        ...(buttonText && buttonUrl ? { buttonText, buttonUrl } : {}),
      };
    }
    setFormError(null);
    try {
      await adminApi('POST', '/broadcasts', { name, content, segment: segment(), paid });
      setName('');
      setTexts({ uz: '', ru: '', en: '' });
      reload();
    } catch (e) {
      setFormError(e);
    }
  }

  return (
    <div className="stack">
      <AdminError error={error ?? actionError} />
      <Table head={[t('name'), t('status'), t('mode'), t('scheduled'), '']}>
        {(data?.items ?? []).map((b) => (
          <tr key={b.id}>
            <td>
              <button className="link-button" onClick={() => setOpen(open === b.id ? null : b.id)}>
                {b.name}
              </button>
            </td>
            <td>{t(`statuses.${b.status}`)}</td>
            <td>{b.paid ? t('paid') : t('free')}</td>
            <td>{b.scheduledAt ? new Date(b.scheduledAt).toLocaleString() : '—'}</td>
            <td>
              {canWrite && b.status === 'draft' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/start`, {}, true)}
                >
                  {t('start')}
                </button>
              )}
              {canWrite && b.status === 'sending' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/pause`)}
                >
                  {t('pause')}
                </button>
              )}
              {canWrite && b.status === 'paused' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/resume`)}
                >
                  {t('resume')}
                </button>
              )}
              {canWrite && ['draft', 'scheduled', 'sending', 'paused'].includes(b.status) && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/cancel`)}
                >
                  {t('cancel')}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>

      {open && detail.data && (
        <section className="card stack" aria-label={t('report')}>
          <h3>{t('report')}</h3>
          <dl className="admin-kv">
            {Object.entries(detail.data.report).map(([key, value]) => (
              <div key={key}>
                <dt>{t(`reportKeys.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {canWrite && (
        <form className="card stack" onSubmit={create}>
          <h3>{t('new')}</h3>
          <label>
            {t('name')}
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={120}
            />
          </label>
          {BROADCAST_LANGS.map((lang) => (
            <label key={lang}>
              {t('text', { lang: lang.toUpperCase() })}
              <textarea
                value={texts[lang]}
                onChange={(e) => setTexts({ ...texts, [lang]: e.target.value })}
                required={lang === 'uz'}
                maxLength={900}
                rows={3}
              />
            </label>
          ))}
          <label>
            {t('buttonText')}
            <input
              value={buttonText}
              onChange={(e) => setButtonText(e.target.value)}
              maxLength={40}
            />
          </label>
          <label>
            {t('buttonUrl')}
            <input
              value={buttonUrl}
              onChange={(e) => setButtonUrl(e.target.value)}
              placeholder="https://"
            />
          </label>
          <fieldset>
            <legend>{t('segmentLangs')}</legend>
            {BROADCAST_LANGS.map((lang) => (
              <label key={lang}>
                <input
                  type="checkbox"
                  checked={langs.includes(lang)}
                  onChange={(e) =>
                    setLangs(e.target.checked ? [...langs, lang] : langs.filter((l) => l !== lang))
                  }
                />{' '}
                {lang.toUpperCase()}
              </label>
            ))}
          </fieldset>
          <label>
            {t('activeDays')}
            <select value={activeDays} onChange={(e) => setActiveDays(e.target.value)}>
              <option value="">{t('anyActivity')}</option>
              <option value="7">{t('last7')}</option>
              <option value="30">{t('last30')}</option>
            </select>
          </label>
          <label>
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />{' '}
            {t('paidMode')}
          </label>
          <div>
            <button type="button" className="secondary" onClick={() => void preview()}>
              {t('preview')}
            </button>
            {audience !== null && <span role="status"> {t('audience', { count: audience })}</span>}
          </div>
          <AdminError error={formError} />
          <button type="submit">{t('save')}</button>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- finance (TZ 8.2.10)

interface InvoiceRow {
  id: string;
  number: string;
  sponsorName: string;
  campaignName: string;
  amountUzs: number;
  paidUzs: number;
  balanceUzs: number;
  status: string;
  overdue: boolean;
  dueAt: string;
}

interface FinanceSummary {
  sponsors: {
    sponsorId: string;
    sponsorName: string;
    invoicedUzs: number;
    paidUzs: number;
    debtUzs: number;
    overdueUzs: number;
  }[];
  totals: { invoicedUzs: number; paidUzs: number; debtUzs: number; overdueUzs: number };
}

const uzs = (n: number) => `${n.toLocaleString('ru-RU')} UZS`;

function Finance() {
  const t = useTranslations('admin.finance');
  const { me } = useAdmin();
  const canWrite = can(me, 'finance.write');
  const invoices = useLoad<{ items: InvoiceRow[] }>('/finance/invoices');
  const summary = useLoad<FinanceSummary>('/finance/summary');
  const campaigns = useLoad<{ id: string; name: string }[]>(
    can(me, 'campaigns.read') ? '/campaigns?status=approved' : null,
  );
  const reload = () => {
    invoices.reload();
    summary.reload();
    campaigns.reload();
  };
  const { run, error: actionError } = useAction(reload);
  const [campaignId, setCampaignId] = useState('');
  const [paying, setPaying] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank_transfer');
  const [reference, setReference] = useState('');

  return (
    <div className="stack">
      <AdminError error={invoices.error ?? summary.error ?? actionError} />
      {summary.data && (
        <dl className="admin-kv" aria-label={t('summary')}>
          {Object.entries(summary.data.totals).map(([key, value]) => (
            <div key={key}>
              <dt>{t(`totals.${key}`)}</dt>
              <dd>{uzs(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      <Table
        head={[
          t('sponsor'),
          t('totals.invoicedUzs'),
          t('totals.paidUzs'),
          t('totals.debtUzs'),
          t('totals.overdueUzs'),
        ]}
      >
        {(summary.data?.sponsors ?? []).map((s) => (
          <tr key={s.sponsorId}>
            <td>{s.sponsorName}</td>
            <td>{uzs(s.invoicedUzs)}</td>
            <td>{uzs(s.paidUzs)}</td>
            <td>{uzs(s.debtUzs)}</td>
            <td>{uzs(s.overdueUzs)}</td>
          </tr>
        ))}
      </Table>

      <Table
        head={[
          t('number'),
          t('sponsor'),
          t('campaign'),
          t('amount'),
          t('balance'),
          t('dueAt'),
          t('status'),
          '',
        ]}
      >
        {(invoices.data?.items ?? []).map((i) => (
          <tr key={i.id}>
            <td>{i.number}</td>
            <td>{i.sponsorName}</td>
            <td>{i.campaignName}</td>
            <td>{uzs(i.amountUzs)}</td>
            <td>{uzs(i.balanceUzs)}</td>
            <td>{new Date(i.dueAt).toLocaleDateString()}</td>
            <td>{i.overdue ? t('overdue') : t(`statuses.${i.status}`)}</td>
            <td>
              {canWrite && i.status === 'issued' && (
                <>
                  <button
                    className="link-button"
                    onClick={() => setPaying(paying === i.id ? null : i.id)}
                  >
                    {t('recordPayment')}
                  </button>
                  {i.paidUzs === 0 && (
                    <button
                      className="link-button"
                      onClick={() => run('POST', `/finance/invoices/${i.id}/cancel`)}
                    >
                      {t('cancel')}
                    </button>
                  )}
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>

      {canWrite && paying && (
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run(
              'POST',
              `/finance/invoices/${paying}/payments`,
              {
                amountUzs: Number(amount),
                method,
                ...(reference ? { reference } : {}),
                idempotencyKey: crypto.randomUUID(),
              },
              true,
            );
            if (ok) {
              setPaying(null);
              setAmount('');
              setReference('');
            }
          }}
        >
          <h3>{t('recordPayment')}</h3>
          <p className="hint">{t('needsCode')}</p>
          <label>
            {t('paymentAmount')}
            <input
              inputMode="numeric"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))}
              required
            />
          </label>
          <label>
            {t('method')}
            <select value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="bank_transfer">{t('methods.bank_transfer')}</option>
              <option value="cash">{t('methods.cash')}</option>
              <option value="other">{t('methods.other')}</option>
            </select>
          </label>
          <label>
            {t('reference')}
            <input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              maxLength={120}
            />
          </label>
          <button type="submit">{t('save')}</button>
        </form>
      )}

      {canWrite && (
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('POST', '/finance/invoices', { campaignId })) setCampaignId('');
          }}
        >
          <h3>{t('issue')}</h3>
          <label>
            {t('campaign')}
            <select value={campaignId} onChange={(e) => setCampaignId(e.target.value)} required>
              <option value="">—</option>
              {(campaigns.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit">{t('issue')}</button>
        </form>
      )}

      <p>
        <a href="/api/v1/admin/finance/export.csv?kind=invoices">{t('exportInvoices')}</a>
        {' · '}
        <a href="/api/v1/admin/finance/export.csv?kind=payments">{t('exportPayments')}</a>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- prizes (TZ 6, 8.2.9)

interface PrizeRow {
  id: string;
  code: string;
  name: string;
  sponsorName: string;
  validityDays: number;
  active: boolean;
  limitMode: string;
  total: number;
  remaining: number;
}

function Prizes() {
  const t = useTranslations('admin.prizes');
  const { me } = useAdmin();
  const canWrite = can(me, 'prizes.write');
  const canImport = can(me, 'vouchers.import');
  const prizes = useLoad<{ items: PrizeRow[] }>('/prizes');
  const sponsors = useLoad<{ id: string; name: string }[]>(
    canWrite && can(me, 'sponsors.read') ? '/sponsors' : null,
  );
  const { run, error: actionError } = useAction(prizes.reload);
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState('');
  const [csv, setCsv] = useState('');
  const [filename, setFilename] = useState('');
  const [importResult, setImportResult] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [form, setForm] = useState({ sponsorId: '', code: '', name: '', validityDays: '30' });

  const doImport = async () => {
    if (!selected) return;
    setImportResult(null);
    try {
      const result = await adminApi<{ imported: number; duplicates: number; invalid: number }>(
        'POST',
        `/prizes/${selected}/vouchers/import`,
        { filename, csv },
        totp,
      );
      takeTotp();
      setImportResult(t('importResult', result));
      setCsv('');
      prizes.reload();
    } catch (e) {
      takeTotp();
      setImportError(e);
    }
  };
  const { totp, takeTotp } = useAdmin();
  const [importError, setImportError] = useState<unknown>(null);

  return (
    <div className="stack">
      <AdminError error={prizes.error ?? actionError ?? importError} />
      <Table
        head={[t('name'), t('sponsor'), t('stock'), t('validity'), t('limitMode'), t('status'), '']}
      >
        {(prizes.data?.items ?? []).map((p) => (
          <tr key={p.id}>
            <td>
              {p.name} <small>({p.code})</small>
            </td>
            <td>{p.sponsorName}</td>
            <td>
              {p.remaining} / {p.total}
            </td>
            <td>{t('days', { count: p.validityDays })}</td>
            <td>{t(`modes.${p.limitMode}`)}</td>
            <td>{p.active ? t('active') : t('inactive')}</td>
            <td>
              <button
                className="link-button"
                onClick={() => setSelected(selected === p.id ? null : p.id)}
              >
                {t('manage')}
              </button>
            </td>
          </tr>
        ))}
      </Table>

      {selected && (
        <div className="card stack">
          <h3>{t('manage')}</h3>
          {canWrite && (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  await run('POST', `/prizes/${selected}/daily-limit`, {
                    dailyLimit: Number(limit),
                  })
                )
                  setLimit('');
              }}
            >
              <label>
                {t('todayLimit')}
                <input
                  inputMode="numeric"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))}
                  required
                />
              </label>
              <button type="submit">{t('confirmLimit')}</button>
            </form>
          )}
          {canWrite && (
            <div className="stack">
              <p className="hint">{t('webhookHint')}</p>
              <p className="hint">{t('needsCode')}</p>
              <button
                type="button"
                onClick={async () => {
                  setSecret(null);
                  try {
                    const res = await adminApi<{ secret: string }>(
                      'POST',
                      `/prizes/${selected}/webhook-secret`,
                      undefined,
                      totp,
                    );
                    takeTotp();
                    setSecret(res.secret);
                  } catch (e) {
                    takeTotp();
                    setImportError(e);
                  }
                }}
              >
                {t('webhookSecret')}
              </button>
              {secret && (
                <p role="status">
                  {t('webhookShown')} <code>{secret}</code>
                </p>
              )}
            </div>
          )}
          {canImport && (
            <div className="stack">
              <p className="hint">{t('importHint')}</p>
              <p className="hint">{t('needsCode')}</p>
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                aria-label={t('csvFile')}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setFilename(file.name);
                  setCsv(await file.text());
                }}
              />
              <button type="button" disabled={!csv} onClick={doImport}>
                {t('import')}
              </button>
              {importResult && <p role="status">{importResult}</p>}
            </div>
          )}
        </div>
      )}

      {canWrite && (
        <form
          className="card stack"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await run('POST', '/prizes', {
              sponsorId: form.sponsorId,
              code: form.code,
              name: form.name,
              validityDays: Number(form.validityDays),
            });
            if (ok) setForm({ sponsorId: '', code: '', name: '', validityDays: '30' });
          }}
        >
          <h3>{t('create')}</h3>
          <label>
            {t('sponsor')}
            <select
              value={form.sponsorId}
              onChange={(e) => setForm({ ...form, sponsorId: e.target.value })}
              required
            >
              <option value="">—</option>
              {(sponsors.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('code')}
            <input
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })}
              pattern="[a-z0-9_-]{2,32}"
              required
            />
          </label>
          <label>
            {t('name')}
            <input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              minLength={2}
              maxLength={120}
              required
            />
          </label>
          <label>
            {t('validity')}
            <input
              inputMode="numeric"
              value={form.validityDays}
              onChange={(e) =>
                setForm({ ...form, validityDays: e.target.value.replace(/\D/g, '') })
              }
              required
            />
          </label>
          <button type="submit">{t('create')}</button>
        </form>
      )}
    </div>
  );
}
