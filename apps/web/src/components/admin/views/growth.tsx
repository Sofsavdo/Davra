'use client';

import { BadgeCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { can } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Table, useLoad } from '../admin-hooks';
import { BarList, DayColumns, Funnel, Meter, num, Panel, PeriodPicker, pct, Stat } from './viz';

interface Sources {
  bySrc: {
    src: string;
    signups: number;
    referred: number;
    verified: number;
    returned: number;
    active7: number;
    returnRate: number;
  }[];
  platforms: { platform: string; users: number }[];
  daily: { day: string; signups: number; referred: number; active: number }[];
}
interface FunnelData {
  steps: { key: string; count: number; fromPrev: number }[];
  verified: number;
  byObject: {
    objectType: string;
    shares: number;
    opens: number;
    answers: number;
    created: number;
    answerRate: number;
  }[];
  bySrc: { src: string; shares: number; opens: number; answers: number; answerRate: number }[];
}
interface Referrers {
  totals: { referred: number; referrers: number; newUsers: number; referredShare: number };
  rows: {
    id: string;
    publicId: string;
    name: string;
    verified: boolean;
    invited: number;
    invitedVerified: number;
    returned: number;
    active7: number;
    shares: number;
    opens: number;
    conversion: number;
    returnRate: number;
  }[];
}

/** Growth: where people come from, how the share loop converts, who brings friends. */
export function Growth() {
  const t = useTranslations('admin.insights');
  const { me } = useAdmin();
  const [days, setDays] = useState(30);
  const sources = useLoad<Sources>(`/insights/sources?days=${days}`);
  const funnel = useLoad<FunnelData>(`/insights/funnel?days=${days}`);
  const refs = useLoad<Referrers>(
    can(me, 'users.read') ? `/insights/referrers?days=${days}` : null,
  );
  const src = (k: string) => (t.has(`sources.${k}`) ? t(`sources.${k}`) : k);
  const obj = (k: string) => (t.has(`objects.${k}`) ? t(`objects.${k}`) : k);
  const platform = (k: string) => (t.has(`platforms.${k}`) ? t(`platforms.${k}`) : k);

  const s = sources.data;
  const totalNew = s?.bySrc.reduce((a, r) => a + r.signups, 0) ?? 0;
  const totalRef = s?.bySrc.reduce((a, r) => a + r.referred, 0) ?? 0;
  const top = s?.bySrc[0];

  return (
    <section className="ins admin-section" data-testid="growth">
      <div className="ins-head">
        <div>
          <h2>{t('growth.title')}</h2>
          <p>{t('growth.subtitle')}</p>
        </div>
        <PeriodPicker days={days} setDays={setDays} />
      </div>
      <AdminError error={sources.error ?? funnel.error ?? refs.error} />

      {s && (
        <div className="ins-stats">
          <Stat label={t('growth.newUsers')} value={num(totalNew)} />
          <Stat
            label={t('growth.viaFriend')}
            value={num(totalRef)}
            tone="mint"
            sub={pct(totalNew === 0 ? 0 : totalRef / totalNew)}
          />
          <Stat
            label={t('growth.topSource')}
            value={top ? src(top.src) : '—'}
            tone="amber"
            sub={
              top ? `${num(top.signups)} · ${pct(totalNew === 0 ? 0 : top.signups / totalNew)}` : ''
            }
          />
          {funnel.data && (
            <Stat
              label={t('growth.creators')}
              value={num(funnel.data.steps.find((x) => x.key === 'creators')?.count ?? 0)}
              tone="coral"
              sub={t('growth.creatorsHint')}
            />
          )}
        </div>
      )}

      <div className="ins-grid">
        {s && (
          <Panel title={t('growth.daily')} hint={t('growth.dailyHint')} wide>
            <DayColumns
              rows={s.daily.map((d) => ({ day: d.day, values: [d.signups, d.referred, d.active] }))}
              series={[
                { label: t('growth.newUsers'), tone: 'accent' },
                { label: t('growth.viaFriend'), tone: 'mint' },
                { label: t('growth.activeDay'), tone: 'amber' },
              ]}
            />
          </Panel>
        )}

        {funnel.data && (
          <Panel title={t('funnel.title')} hint={t('funnel.hint')} testId="funnel">
            <Funnel
              steps={funnel.data.steps.map((x) => ({ ...x, label: t(`funnel.steps.${x.key}`) }))}
            />
          </Panel>
        )}

        {s && (
          <Panel title={t('growth.sourcesTitle')} hint={t('growth.sourcesHint')}>
            <BarList
              empty={t('empty')}
              items={s.bySrc.map((r) => ({ key: r.src, label: src(r.src), count: r.signups }))}
            />
            <h4 className="hint">{t('growth.platforms')}</h4>
            <BarList
              empty={t('empty')}
              items={s.platforms.map((p) => ({
                key: p.platform,
                label: platform(p.platform),
                count: p.users,
              }))}
            />
          </Panel>
        )}

        {s && (
          <Panel title={t('growth.sourceTable')} wide testId="sources">
            <Table
              head={[
                t('cols.source'),
                t('cols.newUsers'),
                t('cols.viaFriend'),
                t('cols.verified'),
                t('cols.returned'),
                t('cols.active7'),
              ]}
            >
              {s.bySrc.map((r) => (
                <tr key={r.src}>
                  <td>
                    <strong>{src(r.src)}</strong>
                  </td>
                  <td>{num(r.signups)}</td>
                  <td>{num(r.referred)}</td>
                  <td>{num(r.verified)}</td>
                  <td>
                    <Meter value={r.returnRate} />
                  </td>
                  <td>{num(r.active7)}</td>
                </tr>
              ))}
            </Table>
          </Panel>
        )}

        {refs.data && (
          <Panel title={t('ref.title')} hint={t('ref.hint')} wide testId="referrers">
            <div className="ins-stats">
              <Stat label={t('ref.people')} value={num(refs.data.totals.referrers)} />
              <Stat label={t('ref.brought')} value={num(refs.data.totals.referred)} tone="mint" />
              <Stat
                label={t('ref.share')}
                value={pct(refs.data.totals.referredShare)}
                tone="amber"
                sub={t('ref.shareHint')}
              />
            </div>
            {refs.data.rows.length === 0 ? (
              <p className="hint">{t('empty')}</p>
            ) : (
              <Table
                head={[
                  '#',
                  t('cols.name'),
                  t('cols.invited'),
                  t('cols.returned'),
                  t('cols.verified'),
                  t('cols.active7'),
                  t('cols.shares'),
                  t('cols.opens'),
                  t('cols.conversion'),
                ]}
              >
                {refs.data.rows.map((r, i) => (
                  <tr key={r.id}>
                    <td>
                      <span className={`ins-rank r${i + 1}`}>{i + 1}</span>
                    </td>
                    <td>
                      <span className="ins-who">
                        {r.name}
                        {r.verified && (
                          <BadgeCheck size={14} className="ins-tg" aria-label="Telegram" />
                        )}
                        <small>{r.publicId}</small>
                      </span>
                    </td>
                    <td>
                      <strong>{num(r.invited)}</strong>
                    </td>
                    <td>
                      <Meter value={r.returnRate} />
                    </td>
                    <td>{num(r.invitedVerified)}</td>
                    <td>{num(r.active7)}</td>
                    <td>{num(r.shares)}</td>
                    <td>{num(r.opens)}</td>
                    <td>
                      <Meter value={r.conversion} />
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Panel>
        )}

        {funnel.data && (
          <Panel title={t('funnel.byObject')} hint={t('funnel.byObjectHint')}>
            <Table
              head={[
                t('cols.object'),
                t('cols.shares'),
                t('cols.opens'),
                t('cols.answers'),
                t('cols.created'),
                t('cols.answerRate'),
              ]}
            >
              {funnel.data.byObject.map((o) => (
                <tr key={o.objectType}>
                  <td>{obj(o.objectType)}</td>
                  <td>{num(o.shares)}</td>
                  <td>{num(o.opens)}</td>
                  <td>{num(o.answers)}</td>
                  <td>{num(o.created)}</td>
                  <td>
                    <Meter value={o.answerRate} />
                  </td>
                </tr>
              ))}
            </Table>
          </Panel>
        )}

        {funnel.data && (
          <Panel title={t('funnel.bySrc')} hint={t('funnel.bySrcHint')}>
            <Table
              head={[
                t('cols.source'),
                t('cols.shares'),
                t('cols.opens'),
                t('cols.answers'),
                t('cols.answerRate'),
              ]}
            >
              {funnel.data.bySrc.map((o) => (
                <tr key={o.src}>
                  <td>{src(o.src)}</td>
                  <td>{num(o.shares)}</td>
                  <td>{num(o.opens)}</td>
                  <td>{num(o.answers)}</td>
                  <td>
                    <Meter value={o.answerRate} />
                  </td>
                </tr>
              ))}
            </Table>
          </Panel>
        )}
      </div>
    </section>
  );
}
