'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { can } from '@/lib/admin';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';

// moderation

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

export function Moderation() {
  const t = useTranslations('admin.moderation');
  const { me } = useAdmin();
  const queue = useLoad<QueueItem[]>('/moderation/queue');
  const queuePaged = usePaged(queue.data ?? []);
  const words = useLoad<WordRow[]>('/word-filters');
  const wordsPaged = usePaged(words.data ?? []);
  const reloadAll = useCallback(() => {
    queue.reload();
    words.reload();
  }, [queue, words]);
  const { run, error } = useAction(reloadAll);
  const [term, setTerm] = useState('');
  const writable = can(me, 'moderation.write');

  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <AdminError error={queue.error ?? words.error ?? error} />
      <h3>{t('queue')}</h3>
      {(queue.data ?? []).length === 0 ? <p className="hint">{t('empty')}</p> : null}
      <ul className="list">
        {queuePaged.rows.map((i) => (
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
      <Pager {...queuePaged.pager} />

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
        {wordsPaged.rows.map((w) => (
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
      <Pager {...wordsPaged.pager} />
    </section>
  );
}
