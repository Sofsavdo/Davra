'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { can, fmtDateTime } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Collapsible } from '../admin-ui';
import { Table, useAction, useLoad } from '../admin-hooks';

interface EventRow {
  publicId: string;
  title: string;
  phase: string;
  closesAt: string;
  xpReward: number;
  picks: number;
  correctOptionId: string | null;
  options: { id: string; label: string; picks: number }[];
}

/** TAXMIN events (TZ 4.7): create, name the winning option, cancel. */
export function Predictions() {
  const t = useTranslations('admin.content');
  const { me } = useAdmin();
  const events = useLoad<EventRow[]>('/predictions');
  const { run, error } = useAction(events.reload);
  const writable = can(me, 'content.write');
  const [uz, setUz] = useState('');
  const [ru, setRu] = useState('');
  const [en, setEn] = useState('');
  const [lines, setLines] = useState('');
  const [closes, setCloses] = useState('');
  const [xp, setXp] = useState('20');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const options = lines
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [a, b, c] = l.split('|').map((s) => s.trim());
        return { uz: a ?? '', ru: b ?? '', en: c ?? '' };
      });
    const ok = await run('POST', '/predictions', {
      titles: { uz, ru, en },
      options,
      closesAt: new Date(closes).toISOString(),
      xpReward: Number(xp),
    });
    if (ok) {
      setUz('');
      setRu('');
      setEn('');
      setLines('');
    }
  };

  return (
    <>
      <h3>{t('predictions')}</h3>
      <AdminError error={events.error ?? error} />
      {writable && (
        <Collapsible label={t('pCreate')}>
          <form className="stack" onSubmit={(e) => void submit(e)} data-testid="prediction-form">
            <input
              value={uz}
              onChange={(e) => setUz(e.target.value)}
              placeholder={t('pTitle')}
              required
            />
            <input value={ru} onChange={(e) => setRu(e.target.value)} placeholder={t('pTitleRu')} />
            <input value={en} onChange={(e) => setEn(e.target.value)} placeholder={t('pTitleEn')} />
            <textarea
              value={lines}
              onChange={(e) => setLines(e.target.value)}
              placeholder={t('pOptions')}
              rows={4}
              required
            />
            <label>
              {t('pCloses')}
              <input
                type="datetime-local"
                value={closes}
                onChange={(e) => setCloses(e.target.value)}
                required
              />
            </label>
            <label>
              {t('pXp')}
              <input
                type="number"
                min={1}
                max={1000}
                value={xp}
                onChange={(e) => setXp(e.target.value)}
              />
            </label>
            <button className="button primary" type="submit">
              {t('pCreate')}
            </button>
          </form>
        </Collapsible>
      )}
      <Table head={[t('text'), t('pPhase'), t('pCloses'), 'XP', t('pPicks'), '']}>
        {(events.data ?? []).map((e) => (
          <tr key={e.publicId}>
            <td>{e.title}</td>
            <td>
              <span className={e.phase === 'open' ? 'chip success' : 'chip muted'}>
                {t.has(`pPhases.${e.phase}`) ? t(`pPhases.${e.phase}`) : e.phase}
              </span>
            </td>
            <td>{fmtDateTime(e.closesAt)}</td>
            <td>{e.xpReward}</td>
            <td>{e.options.map((o) => `${o.label}: ${o.picks}`).join(' · ')}</td>
            <td>
              {writable && (e.phase === 'open' || e.phase === 'closed') && (
                <>
                  {e.options.map((o) => (
                    <button
                      key={o.id}
                      className="link-button"
                      onClick={() =>
                        run('POST', `/predictions/${e.publicId}/resolve`, { optionId: o.id })
                      }
                    >
                      {t('pResolve')}: {o.label}
                    </button>
                  ))}{' '}
                  <button
                    className="link-button"
                    onClick={() => run('POST', `/predictions/${e.publicId}/cancel`)}
                  >
                    {t('pCancel')}
                  </button>
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
