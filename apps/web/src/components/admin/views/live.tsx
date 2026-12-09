'use client';

import { BadgeCheck } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { AdminError } from '../admin-error';
import { Pager, Table, useLoad, usePaged } from '../admin-hooks';
import { BarList, num, Panel, Stat, useAutoReload } from './viz';

interface Live {
  online: number;
  sampled: boolean;
  avgMinutes: number;
  byPlace: { key: string; count: number }[];
  byPlatform: { key: string; count: number }[];
  duration: { key: string; count: number }[];
  last24h: { active: number; signups: number; opens: number };
  people: {
    userId: string;
    publicId: string;
    name: string;
    verified: boolean;
    place: string;
    platform: string;
    minutes: number;
    idleSec: number;
  }[];
}

/** Who is in the app right now, where, and for how long. Refreshes every 15 s. */
export function LiveNow() {
  const t = useTranslations('admin.insights');
  const { data, error, reload } = useLoad<Live>('/insights/live');
  useAutoReload(reload, 15_000);
  const place = (key: string) => {
    if (key.startsWith('game:')) {
      const code = key.slice(5);
      return t('places.game', { name: t.has(`games.${code}`) ? t(`games.${code}`) : code });
    }
    return t.has(`places.${key}`) ? t(`places.${key}`) : key;
  };
  const platform = (key: string) => (t.has(`platforms.${key}`) ? t(`platforms.${key}`) : key);
  const { rows, pager } = usePaged(data?.people ?? [], 25);

  return (
    <section className="ins admin-section" data-testid="live">
      <div className="ins-head">
        <div>
          <h2>{t('live.title')}</h2>
          <p>{t('live.subtitle')}</p>
        </div>
      </div>
      <AdminError error={error} />
      {data && (
        <>
          <div className="ins-live">
            <div className="ins-live-now">
              <span className="ins-live-label">
                <span className="ins-pulse" aria-hidden="true" />
                {t('live.online')}
              </span>
              <strong className="ins-live-number" data-testid="live-online">
                {num(data.online)}
              </strong>
              <span className="ins-live-sub">
                {t('live.avg', { minutes: data.avgMinutes })}
                {data.sampled && ` · ${t('live.sampled')}`}
              </span>
            </div>
            <div className="ins-stats">
              <Stat
                label={t('live.active24')}
                value={num(data.last24h.active)}
                tone="mint"
                sub={t('live.active24Hint')}
              />
              <Stat
                label={t('live.signups24')}
                value={num(data.last24h.signups)}
                tone="amber"
                sub={t('live.signups24Hint')}
              />
              <Stat
                label={t('live.opens24')}
                value={num(data.last24h.opens)}
                tone="coral"
                sub={t('live.opens24Hint')}
              />
            </div>
          </div>
          <div className="ins-grid three">
            <Panel title={t('live.where')} hint={t('live.whereHint')}>
              <BarList
                empty={t('empty')}
                items={data.byPlace.map((p) => ({ ...p, label: place(p.key) }))}
              />
            </Panel>
            <Panel title={t('live.platform')}>
              <BarList
                empty={t('empty')}
                items={data.byPlatform.map((p) => ({ ...p, label: platform(p.key) }))}
              />
            </Panel>
            <Panel title={t('live.duration')} hint={t('live.durationHint')}>
              <BarList
                empty={t('empty')}
                items={data.duration.map((d) => ({
                  ...d,
                  label: t('live.minutesRange', { range: d.key }),
                }))}
              />
            </Panel>
          </div>
          <Panel title={t('live.people')} hint={t('live.peopleHint')} wide>
            {data.people.length === 0 ? (
              <p className="hint">{data.online === 0 ? t('empty') : t('live.noAccess')}</p>
            ) : (
              <>
                <Table
                  head={[
                    t('cols.name'),
                    t('cols.place'),
                    t('cols.platform'),
                    t('cols.inApp'),
                    t('cols.lastSignal'),
                  ]}
                >
                  {rows.map((p) => (
                    <tr key={p.userId}>
                      <td>
                        <span className="ins-who">
                          {p.name}
                          {p.verified && (
                            <BadgeCheck size={14} className="ins-tg" aria-label="Telegram" />
                          )}
                          <small>{p.publicId}</small>
                        </span>
                      </td>
                      <td>{place(p.place)}</td>
                      <td>{platform(p.platform)}</td>
                      <td>{t('live.min', { n: p.minutes })}</td>
                      <td>{t('live.secAgo', { n: p.idleSec })}</td>
                    </tr>
                  ))}
                </Table>
                <Pager {...pager} />
              </>
            )}
          </Panel>
        </>
      )}
    </section>
  );
}
