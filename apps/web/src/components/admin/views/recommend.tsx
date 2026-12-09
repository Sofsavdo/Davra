'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi, can } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Table, useAction, useLoad } from '../admin-hooks';
import { TotpHint } from '../admin-ui';

// prize recommendations (Q92): who deserves a prize, in plain words

type Tier = 'vip' | 'premium' | 'starter';
const TIERS: Tier[] = ['vip', 'premium', 'starter'];
type Tab = 'day' | 'week' | 'live' | 'given' | 'settings';

interface Person {
  publicId: string;
  displayName: string;
  regionCode: string | null;
}
interface Row {
  id: string;
  periodKey: string;
  tier: Tier;
  rank: number;
  xp: number;
  invites: number;
  invitesActive: number;
  games: number;
  channelsPassed: number;
  channelsRequired: number;
  user: Person;
}
interface Given {
  id: string;
  periodType: 'day' | 'week';
  periodKey: string;
  tier: Tier;
  xp: number;
  invites: number;
  prizeName: string;
  decidedAt: string;
  user: Person;
}
interface Live {
  periodKey: string;
  items: {
    userId: string;
    publicId: string;
    displayName: string;
    xp: number;
    invites: number;
    invitesActive: number;
    games: number;
    channelsPassed: number;
    channelsRequired: number;
    score: number;
    eligible: boolean;
    reasons: string[];
  }[];
}
interface Config {
  slots: Record<'day' | 'week', Record<Tier, number>>;
  minInvites: number;
  minXp: number;
  inviteWeight: number;
  prizes: Record<Tier, string>;
}
type AwardResult = { id: string; ok: true } | { id: string; ok: false; code: string };

const dateOf = (iso: string) => new Date(iso).toLocaleDateString('uz-UZ');
const KNOWN_CODES = new Set([
  'IN_REVIEW',
  'NOT_PENDING',
  'NOT_FOUND',
  'ALREADY_WINNER',
  'PRIZE_NOT_SET',
  'NOT_VERIFIED',
  'LEFT_CHANNEL',
  'PRIZE_NOT_ELIGIBLE',
  'PRIZE_SPONSOR_LIMIT',
]);

export function Recommend() {
  const t = useTranslations('admin.recommend');
  const [tab, setTab] = useState<Tab>('day');
  const tabs: Tab[] = ['day', 'week', 'live', 'given', 'settings'];
  return (
    <section className="stack admin-section" data-testid="recommend">
      <h2>{t('title')}</h2>
      <p className="hint">{t('intro')}</p>
      <div className="admin-subtabs-bar" role="tablist">
        {tabs.map((x) => (
          <button
            key={x}
            role="tab"
            aria-selected={tab === x}
            className={tab === x ? 'on' : ''}
            onClick={() => setTab(x)}
          >
            {t(`tabs.${x}`)}
          </button>
        ))}
      </div>
      {(tab === 'day' || tab === 'week') && <Lists period={tab} />}
      {tab === 'live' && <LiveView />}
      {tab === 'given' && <GivenView />}
      {tab === 'settings' && <ConfigView />}
    </section>
  );
}

/** Waiting lists of closed days or weeks, VIP / Premium / Starter. Giving a prize needs the 2FA code. */
function Lists({ period }: { period: 'day' | 'week' }) {
  const t = useTranslations('admin.recommend');
  const { me, totp, takeTotp } = useAdmin();
  const canAward = can(me, 'recommendations.award');
  const list = useLoad<{ items: Row[] }>(`/recommendations?period=${period}`);
  const { run, error: actionError } = useAction(list.reload);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AwardResult[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const toggle = (id: string) =>
    setPicked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const give = async (ids: string[]) => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const r = await adminApi<{ results: AwardResult[] }>(
        'POST',
        '/recommendations/award',
        { ids },
        totp,
      );
      setResult(r.results);
      setPicked(new Set());
      list.reload();
    } catch (e) {
      setError(e);
    } finally {
      takeTotp();
      setBusy(false);
    }
  };

  const periods = [...new Set((list.data?.items ?? []).map((r) => r.periodKey))];
  const label = (key: string) =>
    period === 'day'
      ? t('dayLabel', { date: key })
      : t('weekLabel', {
          from: key,
          to: new Date(Date.parse(`${key}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10),
        });
  const failed = (result ?? []).filter((r): r is Extract<AwardResult, { ok: false }> => !r.ok);

  return (
    <div className="stack">
      <AdminError error={list.error ?? actionError ?? error} />
      {result && (
        <p role="status" className="chip">
          {t('given', { count: result.filter((r) => r.ok).length })}
        </p>
      )}
      {failed.map((f) => (
        <p key={f.id} role="alert" className="error">
          {KNOWN_CODES.has(f.code) ? t(`codes.${f.code}`) : t('codes.generic', { code: f.code })}
        </p>
      ))}
      {list.data && periods.length === 0 && <p className="hint">{t('empty')}</p>}
      {periods.map((key) => (
        <div key={key} className="stack">
          <h3>{label(key)}</h3>
          {TIERS.map((tier) => {
            const rows = (list.data?.items ?? []).filter(
              (r) => r.periodKey === key && r.tier === tier,
            );
            if (rows.length === 0) return null;
            const chosen = rows.filter((r) => picked.has(r.id)).map((r) => r.id);
            return (
              <div key={tier} className="card stack">
                <h4>{t(`tiers.${tier}`)}</h4>
                <Table
                  head={[
                    '',
                    t('rank'),
                    t('person'),
                    t('points'),
                    t('friends'),
                    t('games'),
                    t('channels'),
                    '',
                  ]}
                >
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        {canAward && (
                          <input
                            type="checkbox"
                            aria-label={r.user.displayName}
                            checked={picked.has(r.id)}
                            onChange={() => toggle(r.id)}
                          />
                        )}
                      </td>
                      <td>{r.rank}</td>
                      <td>
                        {r.user.displayName} <small>({r.user.publicId})</small>
                      </td>
                      <td>{r.xp}</td>
                      <td>
                        {r.invites} <small>{t('activeFriends', { count: r.invitesActive })}</small>
                      </td>
                      <td>{r.games}</td>
                      <td>
                        {r.channelsPassed}/{r.channelsRequired}
                      </td>
                      <td>
                        {canAward && (
                          <>
                            <button disabled={busy} onClick={() => void give([r.id])}>
                              {t('give')}
                            </button>{' '}
                            <button className="link-button" onClick={() => setDismissing(r.id)}>
                              {t('dismiss')}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
                {canAward && (
                  <div>
                    <button
                      disabled={busy || chosen.length === 0}
                      onClick={() => void give(chosen)}
                    >
                      {t('giveSelected', { count: chosen.length })}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
      {dismissing && (
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault();
            void run('POST', `/recommendations/${dismissing}/dismiss`, { reason }).then((ok) => {
              if (ok) {
                setDismissing(null);
                setReason('');
              }
            });
          }}
        >
          <label>
            {t('dismissReason')}
            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              minLength={3}
              required
            />
          </label>
          <div>
            <button type="submit">{t('dismiss')}</button>{' '}
            <button type="button" className="secondary" onClick={() => setDismissing(null)}>
              {t('cancel')}
            </button>
          </div>
        </form>
      )}
      <TotpHint>{t('needsCode')}</TotpHint>
    </div>
  );
}

/** The running day or week: who is ahead right now and which rule holds a person back. */
function LiveView() {
  const t = useTranslations('admin.recommend');
  const [period, setPeriod] = useState<'day' | 'week'>('day');
  const live = useLoad<Live>(`/recommendations/live?period=${period}`);
  return (
    <div className="stack">
      <p className="hint">{t('liveHint')}</p>
      <label>
        {t('liveOf')}
        <select value={period} onChange={(e) => setPeriod(e.target.value as 'day' | 'week')}>
          <option value="day">{t('tabs.day')}</option>
          <option value="week">{t('tabs.week')}</option>
        </select>
      </label>
      <AdminError error={live.error} />
      {live.data && (
        <>
          <p className="hint">{t('liveFrom', { date: live.data.periodKey })}</p>
          <Table
            head={[
              t('person'),
              t('points'),
              t('friends'),
              t('games'),
              t('channels'),
              t('score'),
              t('fit'),
            ]}
          >
            {live.data.items.map((r) => (
              <tr key={r.userId}>
                <td>
                  {r.displayName} <small>({r.publicId})</small>
                </td>
                <td>{r.xp}</td>
                <td>
                  {r.invites} <small>{t('activeFriends', { count: r.invitesActive })}</small>
                </td>
                <td>{r.games}</td>
                <td>
                  {r.channelsPassed}/{r.channelsRequired}
                </td>
                <td>{r.score}</td>
                <td>
                  {r.eligible ? (
                    <span className="chip">{t('fits')}</span>
                  ) : (
                    r.reasons.map((x) => (
                      <span key={x} className="chip muted">
                        {t(`reasons.${x}`)}
                      </span>
                    ))
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </>
      )}
    </div>
  );
}

/** Who already got a prize through the lists. */
function GivenView() {
  const t = useTranslations('admin.recommend');
  const given = useLoad<{ items: Given[] }>('/recommendations/awarded');
  return (
    <div className="stack">
      <AdminError error={given.error} />
      {given.data && given.data.items.length === 0 && <p className="hint">{t('noneGiven')}</p>}
      {given.data && given.data.items.length > 0 && (
        <Table
          head={[
            t('person'),
            t('tier'),
            t('prize'),
            t('period'),
            t('points'),
            t('friends'),
            t('when'),
          ]}
        >
          {given.data.items.map((r) => (
            <tr key={r.id}>
              <td>
                {r.user.displayName} <small>({r.user.publicId})</small>
              </td>
              <td>{t(`tiers.${r.tier}`)}</td>
              <td>{r.prizeName}</td>
              <td>
                {t(`tabs.${r.periodType}`)} · {r.periodKey}
              </td>
              <td>{r.xp}</td>
              <td>{r.invites}</td>
              <td>{dateOf(r.decidedAt)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

/** How many places each list has, the rules and which prize each level gives. */
function ConfigView() {
  const t = useTranslations('admin.recommend');
  const { me } = useAdmin();
  const canEdit = can(me, 'settings.write');
  const cfg = useLoad<Config>('/recommendations/config');
  const prizes = useLoad<{ items: { id: string; name: string; sponsorName: string }[] }>('/prizes');
  const { run, error } = useAction(cfg.reload);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const c = cfg.data;
  const val = (key: string, fallback: string | number) => draft[key] ?? String(fallback);
  const set = (key: string) => (e: { target: { value: string } }) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));
  const numbers: [string, string, number][] = c
    ? [
        ['dayVip', 'slots.dayVip', c.slots.day.vip],
        ['dayPremium', 'slots.dayPremium', c.slots.day.premium],
        ['dayStarter', 'slots.dayStarter', c.slots.day.starter],
        ['weekVip', 'slots.weekVip', c.slots.week.vip],
        ['weekPremium', 'slots.weekPremium', c.slots.week.premium],
        ['weekStarter', 'slots.weekStarter', c.slots.week.starter],
        ['minInvites', 'rules.minInvites', c.minInvites],
        ['minXp', 'rules.minXp', c.minXp],
        ['inviteWeight', 'rules.inviteWeight', c.inviteWeight],
      ]
    : [];
  const prizeFields: [string, Tier][] = [
    ['prizeVip', 'vip'],
    ['prizePremium', 'premium'],
    ['prizeStarter', 'starter'],
  ];

  const save = async () => {
    const body: Record<string, number | string> = {};
    for (const [key] of numbers) if (draft[key] !== undefined) body[key] = Number(draft[key]);
    for (const [key] of prizeFields) if (draft[key]) body[key] = draft[key]!;
    if (await run('PUT', '/recommendations/config', body)) {
      setDraft({});
      setSaved(true);
    }
  };

  return (
    <div className="stack">
      <AdminError error={cfg.error ?? error} />
      {c && (
        <>
          <p className="hint">{t('rankHint', { weight: c.inviteWeight })}</p>
          <div className="admin-tiles">
            {numbers.map(([key, label, value]) => (
              <label key={key} className="admin-tile">
                <span className="hint">{t(label)}</span>
                <input
                  type="number"
                  min={0}
                  value={val(key, value)}
                  onChange={set(key)}
                  disabled={!canEdit}
                />
              </label>
            ))}
          </div>
          <h4>{t('prizesTitle')}</h4>
          {prizeFields.map(([key, tier]) => (
            <label key={key}>
              {t(`tiers.${tier}`)}
              <select value={val(key, c.prizes[tier])} onChange={set(key)} disabled={!canEdit}>
                <option value="">{t('noPrize')}</option>
                {(prizes.data?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {p.sponsorName}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {canEdit && (
            <div>
              <button onClick={() => void save()}>{t('save')}</button>{' '}
              {saved && <span className="chip">{t('saved')}</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
