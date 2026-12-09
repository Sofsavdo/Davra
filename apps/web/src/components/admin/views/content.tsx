'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { can, fmtDate } from '@/lib/admin';
import { Questions } from './questions';
import { Table, useAction, useLoad } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { ExternalGames } from './external-games';
import { Banks, CardTemplates } from './banks';
import { Predictions } from './predictions';
import { SubTabs } from '../admin-ui';

// content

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

export function Content() {
  const t = useTranslations('admin.content');
  const { me } = useAdmin();
  const games = useLoad<GameRow[]>('/games');
  const seasons = useLoad<SeasonRow[]>('/seasons');
  const reloadAll = useCallback(() => {
    games.reload();
    seasons.reload();
  }, [games, seasons]);
  const { run, error, busy } = useAction(reloadAll);
  const writable = can(me, 'content.write');

  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <AdminError error={games.error ?? seasons.error ?? error} />
      <SubTabs
        tabs={[
          {
            id: 'games',
            label: t('games'),
            content: (
              <>
                <Table head={[t('game'), t('live'), t('enabled'), 'XP', t('attempts'), '']}>
                  {(games.data ?? []).map((g) => (
                    <tr key={g.code}>
                      <td>
                        <strong>
                          {t.has(`gameNames.${g.code}`) ? t(`gameNames.${g.code}`) : g.code}
                        </strong>{' '}
                        <small className="hint">{g.code}</small>
                      </td>
                      <td>{g.live ? '✓' : ''}</td>
                      <td>
                        <span className={g.enabled ? 'chip success' : 'chip error'}>
                          {g.enabled ? t('on') : t('off')}
                        </span>
                      </td>
                      <td>{g.xpReward}</td>
                      <td>{g.attemptLimit}</td>
                      <td>
                        {writable ? (
                          <button
                            className="link-button"
                            disabled={busy}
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
                      <td>{fmtDate(s.startsAt)}</td>
                      <td>{fmtDate(s.endsAt)}</td>
                    </tr>
                  ))}
                </Table>
              </>
            ),
          },
          {
            id: 'questions',
            label: t('questionsTab'),
            content: (
              <Questions writable={writable} seasons={(seasons.data ?? []).map((x) => x.code)} />
            ),
          },
          { id: 'banks', label: t('banksTab'), content: <Banks writable={writable} /> },
          { id: 'cards', label: t('cardsTab'), content: <CardTemplates /> },
          { id: 'predictions', label: t('predictions'), content: <Predictions /> },
          { id: 'external', label: t('external'), content: <ExternalGames /> },
        ]}
      />
    </section>
  );
}
