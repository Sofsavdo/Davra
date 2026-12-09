'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { can } from '@/lib/admin';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Collapsible } from '../admin-ui';
import { Table, useAction, useLoad } from '../admin-hooks';

interface GameRow {
  code: string;
  title: string;
  url: string;
  active: boolean;
  playable: boolean;
  licenseUntil: string | null;
  adRights: { adsAllowed?: boolean; notes?: string };
  xpReward: number;
}

/** Provider games and their licences (TZ 4.8): create or update a record, switch it on or off. */
export function ExternalGames() {
  const t = useTranslations('admin.content');
  const { me } = useAdmin();
  const games = useLoad<GameRow[]>('/external-games');
  const { run, error } = useAction(games.reload);
  const writable = can(me, 'content.write');
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [until, setUntil] = useState('');
  const [ads, setAds] = useState('');
  const [active, setActive] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run('PUT', `/external-games/${code}`, {
      titles: { uz: title },
      url,
      publicKey: key,
      active,
      ...(until ? { licenseUntil: new Date(until).toISOString() } : {}),
      adRights: { adsAllowed: false, notes: ads },
    });
    if (ok) {
      setCode('');
      setTitle('');
      setUrl('');
      setKey('');
      setAds('');
    }
  };

  return (
    <>
      <h3>{t('external')}</h3>
      <AdminError error={games.error ?? error} />
      {writable && (
        <Collapsible label={t('eAdd')}>
          <form className="stack" onSubmit={(e) => void submit(e)} data-testid="external-form">
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('eCode')}
              required
            />
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('text')}
              required
            />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t('eUrl')}
              required
            />
            <textarea
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={t('eKey')}
              rows={3}
              required
            />
            <label>
              {t('eUntil')}
              <input
                type="datetime-local"
                value={until}
                onChange={(e) => setUntil(e.target.value)}
              />
            </label>
            <input value={ads} onChange={(e) => setAds(e.target.value)} placeholder={t('eAds')} />
            <label>
              <input
                type="checkbox"
                checked={active}
                onChange={(e) => setActive(e.target.checked)}
              />{' '}
              {t('eActive')}
            </label>
            <button className="button primary" type="submit">
              {t('eSave')}
            </button>
          </form>
        </Collapsible>
      )}
      <Table head={[t('code'), t('text'), t('eActive'), t('eUntil'), 'XP']}>
        {(games.data ?? []).map((g) => (
          <tr key={g.code}>
            <td>{g.code}</td>
            <td>{g.title}</td>
            <td>{g.playable ? '✓' : g.active ? '⏰' : '✗'}</td>
            <td>{g.licenseUntil ? new Date(g.licenseUntil).toLocaleDateString() : '—'}</td>
            <td>{g.xpReward}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}
