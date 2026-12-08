'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { can } from '@/lib/admin';
import { Pager, Table, useAction, useLoad } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { ExternalGames } from './external-games';
import { Predictions } from './predictions';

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

interface QuestionRow {
  id: string;
  lang: string;
  section: string;
  text: string;
  status: string;
}

export function Content() {
  const t = useTranslations('admin.content');
  const { me } = useAdmin();
  const games = useLoad<GameRow[]>('/games');
  const seasons = useLoad<SeasonRow[]>('/seasons');
  const [qPage, setQPage] = useState(0);
  const Q_SIZE = 25;
  const questions = useLoad<{ total: number; items: QuestionRow[] }>(
    `/questions?limit=${Q_SIZE}&offset=${qPage * Q_SIZE}`,
  );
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

      <Predictions />

      <ExternalGames />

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
      <Pager
        page={qPage}
        pages={Math.max(1, Math.ceil((questions.data?.total ?? 0) / Q_SIZE))}
        setPage={setQPage}
      />
    </section>
  );
}
