'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { AdminError } from '../admin-error';
import { Table, useLoad } from '../admin-hooks';
import { DayColumns, Meter, num, Panel, PeriodPicker, pct, Stat, timeAgo } from './viz';

interface PromoData {
  sellzen: { configured: boolean; prizes: number; failedBatches: number; mismatches: number };
  totals: {
    available: number;
    given: number;
    redeemed: number;
    expired: number;
    givenPeriod: number;
    redeemedPeriod: number;
    redeemRate: number;
  };
  prizes: {
    id: string;
    name: string;
    sponsor: string;
    connector: string | null;
    tier: string | null;
    active: boolean;
    minStock: number;
    validityDays: number;
    available: number;
    reserved: number;
    assigned: number;
    delivered: number;
    redeemed: number;
    expired: number;
    revoked: number;
    failed: number;
    given: number;
    givenPeriod: number;
    redeemRate: number;
    lowStock: boolean;
  }[];
  batches: {
    id: string;
    prize: string;
    requested: number;
    imported: number;
    status: string;
    error: string | null;
    reconcileState: string | null;
    partnerRedeemed: number | null;
    createdAt: string;
  }[];
  events: {
    prize: string;
    from: string | null;
    to: string;
    actor: string;
    reason: string | null;
    at: string;
  }[];
  daily: { day: string; given: number; redeemed: number }[];
}

const FLOW = ['order', 'stock', 'win', 'claim', 'redeem', 'expire'] as const;

/** Promo codes end to end: Sellzen orders, stock, who got a code, who used it. Codes are never shown. */
export function Promo() {
  const t = useTranslations('admin.insights');
  const [days, setDays] = useState(30);
  const { data, error } = useLoad<PromoData>(`/insights/vouchers?days=${days}`);
  const status = (s: string) => (t.has(`vstatus.${s}`) ? t(`vstatus.${s}`) : s);

  return (
    <section className="ins admin-section" data-testid="promo">
      <div className="ins-head">
        <div>
          <h2>{t('promo.title')}</h2>
          <p>{t('promo.subtitle')}</p>
        </div>
        <PeriodPicker days={days} setDays={setDays} />
      </div>
      <AdminError error={error} />

      <Panel title={t('promo.how')} wide>
        <ol className="ins-flow">
          {FLOW.map((k) => (
            <li key={k}>
              <strong>{t(`promo.flow.${k}.title`)}</strong>
              <span>{t(`promo.flow.${k}.text`)}</span>
            </li>
          ))}
        </ol>
      </Panel>

      {data && (
        <>
          <div className="ins-stats">
            <Stat
              label={t('promo.sellzen')}
              value={data.sellzen.configured ? t('promo.on') : t('promo.off')}
              tone={data.sellzen.configured ? 'mint' : 'coral'}
              sub={t('promo.sellzenPrizes', { n: data.sellzen.prizes })}
            />
            <Stat label={t('promo.inStock')} value={num(data.totals.available)} />
            <Stat
              label={t('promo.given')}
              value={num(data.totals.given)}
              tone="amber"
              sub={t('promo.inPeriod', { n: data.totals.givenPeriod })}
            />
            <Stat
              label={t('promo.redeemed')}
              value={num(data.totals.redeemed)}
              tone="mint"
              sub={t('promo.inPeriod', { n: data.totals.redeemedPeriod })}
            />
            <Stat
              label={t('promo.rate')}
              value={pct(data.totals.redeemRate)}
              tone="accent"
              sub={t('promo.rateHint')}
            />
            <Stat
              label={t('promo.problems')}
              value={num(data.sellzen.failedBatches + data.sellzen.mismatches)}
              tone={data.sellzen.failedBatches + data.sellzen.mismatches > 0 ? 'coral' : 'mint'}
              sub={t('promo.problemsHint', {
                failed: data.sellzen.failedBatches,
                mismatch: data.sellzen.mismatches,
              })}
            />
          </div>

          <Panel
            title={t('promo.byPrize')}
            hint={t('promo.byPrizeHint')}
            wide
            testId="promo-prizes"
          >
            {data.prizes.length === 0 ? (
              <p className="hint">{t('empty')}</p>
            ) : (
              <Table
                head={[
                  t('cols.sponsor'),
                  t('cols.prize'),
                  t('cols.source'),
                  t('cols.stock'),
                  t('cols.waiting'),
                  t('cols.givenCol'),
                  t('cols.redeemedCol'),
                  t('cols.expired'),
                  t('cols.rate'),
                ]}
              >
                {data.prizes.map((p) => (
                  <tr key={p.id}>
                    <td>{p.sponsor}</td>
                    <td>
                      <strong>{p.name}</strong>{' '}
                      {!p.active && <span className="ins-chip">{t('promo.paused')}</span>}
                    </td>
                    <td>
                      {p.connector === 'sellzen' ? (
                        <span className="ins-chip good">Sellzen · {p.tier}</span>
                      ) : (
                        <span className="ins-chip">{t('promo.csv')}</span>
                      )}
                    </td>
                    <td>
                      <span className={p.lowStock ? 'ins-low' : ''}>{num(p.available)}</span>
                      {p.lowStock && <span className="ins-chip bad">{t('promo.low')}</span>}
                    </td>
                    <td>{num(p.reserved + p.assigned)}</td>
                    <td>{num(p.given)}</td>
                    <td>{num(p.redeemed)}</td>
                    <td>{num(p.expired)}</td>
                    <td>
                      <Meter value={p.redeemRate} />
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>

          <div className="ins-grid">
            <Panel title={t('promo.daily')} wide>
              <DayColumns
                rows={data.daily.map((d) => ({ day: d.day, values: [d.given, d.redeemed] }))}
                series={[
                  { label: t('promo.given'), tone: 'amber' },
                  { label: t('promo.redeemed'), tone: 'mint' },
                ]}
              />
            </Panel>
            <Panel title={t('promo.orders')} hint={t('promo.ordersHint')} testId="promo-orders">
              {data.batches.length === 0 ? (
                <p className="hint">{t('promo.noOrders')}</p>
              ) : (
                <Table
                  head={[
                    t('cols.time'),
                    t('cols.prize'),
                    t('cols.requested'),
                    t('cols.status'),
                    t('cols.check'),
                  ]}
                >
                  {data.batches.map((b) => (
                    <tr key={b.id}>
                      <td className="ins-mono">{timeAgo(b.createdAt)}</td>
                      <td>{b.prize}</td>
                      <td>
                        {num(b.imported)} / {num(b.requested)}
                      </td>
                      <td>
                        <span
                          className={`ins-chip ${b.status === 'imported' ? 'good' : b.status === 'failed' ? 'bad' : 'warn'}`}
                          title={b.error ?? undefined}
                        >
                          {t(`batch.${b.status}`)}
                        </span>
                        {b.error && <div className="hint ins-mono">{b.error}</div>}
                      </td>
                      <td>
                        {b.reconcileState ? (
                          <span
                            className={`ins-chip ${b.reconcileState === 'ok' ? 'good' : 'bad'}`}
                          >
                            {t(`reconcile.${b.reconcileState === 'ok' ? 'ok' : 'mismatch'}`)}
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
            </Panel>
            <Panel title={t('promo.events')} hint={t('promo.eventsHint')}>
              {data.events.length === 0 ? (
                <p className="hint">{t('empty')}</p>
              ) : (
                <Table head={[t('cols.time'), t('cols.prize'), t('cols.change'), t('cols.by')]}>
                  {data.events.map((e, i) => (
                    <tr key={`${e.at}-${i}`}>
                      <td className="ins-mono">{timeAgo(e.at)}</td>
                      <td>{e.prize}</td>
                      <td>
                        {e.from ? `${status(e.from)} → ` : ''}
                        <strong>{status(e.to)}</strong>
                        {e.reason && <div className="hint">{e.reason}</div>}
                      </td>
                      <td>{t.has(`actors.${e.actor}`) ? t(`actors.${e.actor}`) : e.actor}</td>
                    </tr>
                  ))}
                </Table>
              )}
            </Panel>
          </div>
        </>
      )}
    </section>
  );
}
