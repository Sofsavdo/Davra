'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { adminApi, can, fmtDate } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Collapsible } from '../admin-ui';
import { Table, useAction, useLoad } from '../admin-hooks';

type Kind = 'telegram_channel' | 'instagram';

interface Stats {
  opened: number;
  passed: number;
  verified: number;
  joinRequested: number;
  skipped: number;
  revoked: number;
  after24h: { stayed: number; left: number };
  after7d: { stayed: number; left: number };
  netSubscribers: number;
  xpGranted: number;
}

interface TaskRow {
  id: string;
  kind: Kind;
  sponsorId: string | null;
  sponsorName: string | null;
  campaignId: string | null;
  campaignName: string | null;
  channel: string | null;
  url: string;
  titles: Record<string, string>;
  xp: number;
  required: boolean;
  active: boolean;
  running: boolean;
  startsAt: string | null;
  endsAt: string | null;
  maxCompletions: number | null;
  sort: number;
  stats: Stats | null;
}

interface Options {
  sponsors: { id: string; name: string }[];
  campaigns: { id: string; name: string; sponsorId: string; status: string }[];
}

interface Draft {
  kind: Kind;
  sponsorId: string;
  campaignId: string;
  channel: string;
  url: string;
  uz: string;
  ru: string;
  en: string;
  xp: string;
  required: boolean;
  active: boolean;
  startsAt: string;
  endsAt: string;
  maxCompletions: string;
  sort: string;
}

const EMPTY: Draft = {
  kind: 'telegram_channel',
  sponsorId: '',
  campaignId: '',
  channel: '',
  url: '',
  uz: '',
  ru: '',
  en: '',
  xp: '30',
  required: false,
  active: true,
  startsAt: '',
  endsAt: '',
  maxCompletions: '',
  sort: '0',
};

/** ISO time → the value a `datetime-local` input shows (the admin's own clock). */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDraft(row: TaskRow): Draft {
  return {
    kind: row.kind,
    sponsorId: row.sponsorId ?? '',
    campaignId: row.campaignId ?? '',
    channel: row.channel ?? '',
    url: row.url,
    uz: row.titles.uz ?? '',
    ru: row.titles.ru ?? '',
    en: row.titles.en ?? '',
    xp: String(row.xp),
    required: row.required,
    active: row.active,
    startsAt: toLocalInput(row.startsAt),
    endsAt: toLocalInput(row.endsAt),
    maxCompletions: row.maxCompletions ? String(row.maxCompletions) : '',
    sort: String(row.sort),
  };
}

function toBody(d: Draft) {
  const telegram = d.kind === 'telegram_channel';
  return {
    kind: d.kind,
    sponsorId: d.sponsorId || null,
    campaignId: d.sponsorId && d.campaignId ? d.campaignId : null,
    channel: telegram ? d.channel.trim() : null,
    url: d.url.trim() || null,
    titles: { uz: d.uz, ru: d.ru, en: d.en },
    xp: Number(d.xp) || 0,
    required: telegram && !d.sponsorId && d.required,
    active: d.active,
    startsAt: d.startsAt ? new Date(d.startsAt).toISOString() : null,
    endsAt: d.endsAt ? new Date(d.endsAt).toISOString() : null,
    maxCompletions: d.maxCompletions ? Number(d.maxCompletions) : null,
    sort: Number(d.sort) || 0,
  };
}

/** The task form: new task or editing one (TZ 8.2 "Kanal gate"). */
function TaskForm({
  initial,
  editingId,
  options,
  run,
  onDone,
}: {
  initial: Draft;
  editingId: string | null;
  options: Options | null;
  run: ReturnType<typeof useAction>['run'];
  onDone(): void;
}) {
  const t = useTranslations('admin.tasks');
  const [d, setD] = useState<Draft>(initial);
  const [bot, setBot] = useState<{
    ok: boolean;
    title: string | null;
    error: string | null;
  } | null>(null);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setD((x) => ({ ...x, [key]: value }));
  const telegram = d.kind === 'telegram_channel';
  const campaigns = (options?.campaigns ?? []).filter((c) => c.sponsorId === d.sponsorId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = editingId
      ? await run('PUT', `/tasks/${editingId}`, toBody(d))
      : await run('POST', '/tasks', toBody(d));
    if (ok) {
      setD(EMPTY);
      onDone();
    }
  }

  async function checkBot() {
    setBot(null);
    try {
      setBot(
        await adminApi<{ ok: boolean; title: string | null; error: string | null }>(
          'POST',
          '/tasks/bot-check',
          { channel: d.channel.trim() },
        ),
      );
    } catch {
      setBot({ ok: false, title: null, error: t('botBadChannel') });
    }
  }

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} data-testid="task-form">
      <label>
        {t('kind')}
        <select value={d.kind} onChange={(e) => set('kind', e.target.value as Kind)}>
          <option value="telegram_channel">{t('kinds.telegram_channel')}</option>
          <option value="instagram">{t('kinds.instagram')}</option>
        </select>
      </label>
      <label>
        {t('owner')}
        <select
          value={d.sponsorId}
          onChange={(e) => setD((x) => ({ ...x, sponsorId: e.target.value, campaignId: '' }))}
        >
          <option value="">{t('platform')}</option>
          {(options?.sponsors ?? []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      {d.sponsorId && (
        <label>
          {t('campaign')}
          <select value={d.campaignId} onChange={(e) => set('campaignId', e.target.value)}>
            <option value="">{t('noCampaign')}</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {telegram && (
        <label>
          {t('channel')}
          <input
            value={d.channel}
            onChange={(e) => set('channel', e.target.value)}
            placeholder="@davra_uz"
            required
            data-testid="task-channel"
          />
        </label>
      )}
      <label>
        {telegram ? t('urlTelegram') : t('urlInstagram')}
        <input
          value={d.url}
          onChange={(e) => set('url', e.target.value)}
          placeholder={telegram ? 'https://t.me/+…' : 'https://instagram.com/…'}
          required={!telegram}
        />
      </label>
      <label>
        {t('titleUz')}
        <input
          value={d.uz}
          onChange={(e) => set('uz', e.target.value)}
          required
          maxLength={120}
          data-testid="task-title-uz"
        />
      </label>
      <label>
        {t('titleRu')}
        <input value={d.ru} onChange={(e) => set('ru', e.target.value)} maxLength={120} />
      </label>
      <label>
        {t('titleEn')}
        <input value={d.en} onChange={(e) => set('en', e.target.value)} maxLength={120} />
      </label>
      <label>
        {t('xp')}
        <input
          type="number"
          min={0}
          max={1000}
          value={d.xp}
          onChange={(e) => set('xp', e.target.value)}
          data-testid="task-xp"
        />
      </label>
      <label>
        {t('starts')}
        <input
          type="datetime-local"
          value={d.startsAt}
          onChange={(e) => set('startsAt', e.target.value)}
        />
      </label>
      <label>
        {t('ends')}
        <input
          type="datetime-local"
          value={d.endsAt}
          onChange={(e) => set('endsAt', e.target.value)}
        />
      </label>
      <label>
        {t('limit')}
        <input
          type="number"
          min={1}
          value={d.maxCompletions}
          onChange={(e) => set('maxCompletions', e.target.value)}
          placeholder={t('noLimit')}
        />
      </label>
      <label>
        {t('sort')}
        <input type="number" value={d.sort} onChange={(e) => set('sort', e.target.value)} />
      </label>
      {telegram && !d.sponsorId && (
        <label>
          <input
            type="checkbox"
            checked={d.required}
            onChange={(e) => set('required', e.target.checked)}
            data-testid="task-required"
          />
          {t('required')}
        </label>
      )}
      <label>
        <input
          type="checkbox"
          checked={d.active}
          onChange={(e) => set('active', e.target.checked)}
        />
        {t('active')}
      </label>
      <p className="hint">
        {telegram ? (d.sponsorId ? t('hintSponsor') : t('hintPlatform')) : t('hintInstagram')}
      </p>
      {telegram && (
        <div className="admin-toolbar">
          <button
            type="button"
            className="button secondary"
            onClick={() => void checkBot()}
            disabled={!d.channel.trim()}
          >
            {t('botCheck')}
          </button>
          {bot && (
            <span className={bot.ok ? 'chip success' : 'chip error'} role="status">
              {bot.ok
                ? t('botOk', { title: bot.title ?? d.channel })
                : bot.error
                  ? t('botError', { error: bot.error })
                  : t('botNotAdmin')}
            </span>
          )}
        </div>
      )}
      <div className="admin-toolbar">
        <button className="button primary" type="submit">
          {editingId ? t('save') : t('create')}
        </button>
        {editingId && (
          <button type="button" className="button secondary" onClick={onDone}>
            {t('cancel')}
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * Tasks (TZ 3, 5.1, 8.2): Davra's own mandatory channel and the optional sponsor channel and Instagram
 * tasks that give XP.
 */
export function Tasks() {
  const t = useTranslations('admin.tasks');
  const tn = useTranslations('admin.nav');
  const { me } = useAdmin();
  const list = useLoad<TaskRow[]>('/tasks');
  const options = useLoad<Options>('/tasks/options');
  const { run, error } = useAction(list.reload);
  const writable = can(me, 'campaigns.write');
  const [editing, setEditing] = useState<TaskRow | null>(null);
  const [formKey, setFormKey] = useState(0);
  const rows = list.data ?? [];
  const gates = rows.filter((r) => r.required && r.running);

  const reset = () => {
    setEditing(null);
    setFormKey((k) => k + 1);
  };

  const state = (r: TaskRow) =>
    r.running ? (
      <span className="chip success">{t('states.running')}</span>
    ) : r.active ? (
      <span className="chip warning">{t('states.waiting')}</span>
    ) : (
      <span className="chip muted">{t('states.off')}</span>
    );

  return (
    <section className="stack admin-section">
      <h2>{tn('tasks')}</h2>
      <p className="hint">{t('intro')}</p>
      <AdminError error={list.error ?? options.error ?? error} />
      <p data-testid="gate-state">
        <span className={gates.length ? 'chip success' : 'chip muted'}>
          {gates.length
            ? t('gateOn', { channels: gates.map((g) => g.channel).join(', ') })
            : t('gateOff')}
        </span>
      </p>
      {writable && (
        <Collapsible
          key={`${formKey}-${editing?.id ?? 'new'}`}
          label={editing ? t('editTitle', { title: editing.titles.uz ?? '' }) : t('create')}
          defaultOpen={editing !== null}
          testId="task-create"
        >
          <TaskForm
            initial={editing ? toDraft(editing) : EMPTY}
            editingId={editing?.id ?? null}
            options={options.data}
            run={run}
            onDone={reset}
          />
        </Collapsible>
      )}
      <Table
        head={[
          t('task'),
          t('owner'),
          t('xp'),
          t('state'),
          t('passed'),
          t('after24h'),
          t('after7d'),
          t('xpGranted'),
          '',
        ]}
      >
        {rows.map((r) => (
          <tr key={r.id} data-testid="task-row">
            <td>
              <b>{r.titles.uz}</b>
              <br />
              <span className="hint">
                {r.kind === 'telegram_channel' ? r.channel : r.url}
                {r.required && ` · ${t('requiredShort')}`}
              </span>
            </td>
            <td>
              {r.sponsorName ?? t('platform')}
              {r.campaignName && (
                <>
                  <br />
                  <span className="hint">{r.campaignName}</span>
                </>
              )}
            </td>
            <td>{r.xp} XP</td>
            <td>
              {state(r)}
              {(r.startsAt || r.endsAt) && (
                <>
                  <br />
                  <span className="hint">
                    {r.startsAt ? fmtDate(r.startsAt) : '…'} – {r.endsAt ? fmtDate(r.endsAt) : '…'}
                  </span>
                </>
              )}
            </td>
            <td>
              {r.stats?.passed ?? 0}
              {r.maxCompletions ? ` / ${r.maxCompletions}` : ''}
            </td>
            <td>
              {r.kind === 'telegram_channel'
                ? `${r.stats?.after24h.stayed ?? 0} / ${r.stats?.after24h.left ?? 0}`
                : '—'}
            </td>
            <td>
              {r.kind === 'telegram_channel'
                ? `${r.stats?.after7d.stayed ?? 0} / ${r.stats?.after7d.left ?? 0}`
                : '—'}
            </td>
            <td>{r.stats?.xpGranted ?? 0} XP</td>
            <td>
              {writable && (
                <>
                  <button
                    className="link-button"
                    onClick={() => {
                      setEditing(r);
                      setFormKey((k) => k + 1);
                    }}
                  >
                    {t('edit')}
                  </button>{' '}
                  <button
                    className="link-button"
                    onClick={() =>
                      void run(
                        'PUT',
                        `/tasks/${r.id}`,
                        toBody({ ...toDraft(r), active: !r.active }),
                      )
                    }
                  >
                    {r.active ? t('turnOff') : t('turnOn')}
                  </button>
                  {!r.stats && (
                    <>
                      {' '}
                      <button
                        className="link-button danger"
                        onClick={() => void run('DELETE', `/tasks/${r.id}`)}
                      >
                        {t('delete')}
                      </button>
                    </>
                  )}
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <p className="hint">{t('statsHint')}</p>
    </section>
  );
}
