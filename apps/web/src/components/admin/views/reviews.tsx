'use client';

import { useTranslations } from 'next-intl';
import { fmtDateTime } from '@/lib/admin';
import { useState } from 'react';
import { AdminError } from '../admin-error';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { TotpHint } from '../admin-ui';

interface Review {
  id: string;
  reason: 'high_value' | 'new_account';
  source: string;
  status: 'pending' | 'approved' | 'rejected';
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
  prize: string;
  sponsor: string;
  user: {
    publicId: string;
    displayName: string;
    regionCode: string | null;
    accountAgeDays: number;
    telegramId: string | null;
    invitedFriends: number;
  };
}

type Tab = 'pending' | 'approved' | 'rejected';
const TABS: Tab[] = ['pending', 'approved', 'rejected'];

/** "G‘oliblarni tasdiqlash": winners held for a look before a prize is given (TZ 7.5, Q71). */
export function Reviews() {
  const t = useTranslations('admin.reviews');
  const [tab, setTab] = useState<Tab>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const list = useLoad<{ items: Review[] }>(`/prize-reviews?status=${tab}`);
  const { run, error } = useAction(list.reload);
  const paged = usePaged(list.data?.items ?? [], 15);
  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <p className="hint">{t('hint')}</p>
      <TotpHint>{t('confirmNote')}</TotpHint>
      <AdminError error={list.error ?? error} />
      <div className="admin-subtabs-bar">
        {TABS.map((x) => (
          <button key={x} type="button" className={x === tab ? 'on' : ''} onClick={() => setTab(x)}>
            {t(`tabs.${x}`)}
          </button>
        ))}
      </div>
      {list.data && list.data.items.length === 0 && <p className="hint">{t('empty')}</p>}
      {paged.rows.length > 0 && (
        <Table
          head={[
            t('person'),
            t('prize'),
            t('why'),
            t('facts'),
            t('when'),
            tab === 'pending' ? '' : t('note'),
          ]}
        >
          {paged.rows.map((r) => (
            <tr key={r.id}>
              <td>
                {r.user.displayName}
                <br />
                <span className="hint">{r.user.publicId}</span>
              </td>
              <td>
                {r.prize}
                <br />
                <span className="hint">{r.sponsor}</span>
              </td>
              <td>{t.has(`reasons.${r.reason}`) ? t(`reasons.${r.reason}`) : r.reason}</td>
              <td>
                {t('age', { days: r.user.accountAgeDays })}
                <br />
                {t('friends', { count: r.user.invitedFriends })}
                <br />
                <span className="hint">Telegram ID: {r.user.telegramId ?? '—'}</span>
              </td>
              <td>{fmtDateTime(r.createdAt)}</td>
              <td>
                {tab === 'pending' ? (
                  <div className="stack">
                    <input
                      placeholder={t('notePlaceholder')}
                      value={notes[r.id] ?? ''}
                      onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })}
                      maxLength={300}
                    />
                    <div className="row">
                      <button
                        type="button"
                        onClick={() =>
                          run('POST', `/prize-reviews/${r.id}/approve`, { note: notes[r.id] }, true)
                        }
                      >
                        {t('approve')}
                      </button>
                      <button
                        type="button"
                        className="link-button danger"
                        onClick={() =>
                          run('POST', `/prize-reviews/${r.id}/reject`, { note: notes[r.id] }, true)
                        }
                      >
                        {t('reject')}
                      </button>
                    </div>
                  </div>
                ) : (
                  (r.note ?? '')
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <Pager {...paged.pager} />
    </section>
  );
}
