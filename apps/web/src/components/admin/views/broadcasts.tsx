'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { adminApi, can, fmtDateTime } from '@/lib/admin';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { Collapsible } from '../admin-ui';

// broadcasts (TZ 5.2, 8.2.7)

interface BroadcastRow {
  id: string;
  name: string;
  status: string;
  paid: boolean;
  scheduledAt: string | null;
}

interface BroadcastDetail extends BroadcastRow {
  report: {
    queued: number;
    pending: number;
    delivered: number;
    blocked: number;
    failed: number;
    skipped: number;
    clicked: number;
    optedOut: number;
    starsCost: number;
  };
}

const BROADCAST_LANGS = ['uz', 'ru', 'en'] as const;

export function Broadcasts() {
  const t = useTranslations('admin.broadcasts');
  const tn = useTranslations('admin.nav');
  const { me } = useAdmin();
  const canWrite = can(me, 'broadcast.write');
  const { data, error, reload } = useLoad<{ items: BroadcastRow[] }>('/broadcasts');
  const broadcastsPaged = usePaged(data?.items ?? []);
  const { run, error: actionError } = useAction(reload);
  const [open, setOpen] = useState<string | null>(null);
  const detail = useLoad<BroadcastDetail>(open ? `/broadcasts/${open}` : null);

  const [name, setName] = useState('');
  const [texts, setTexts] = useState<Record<string, string>>({ uz: '', ru: '', en: '' });
  const [buttonText, setButtonText] = useState('');
  const [buttonUrl, setButtonUrl] = useState('');
  const [langs, setLangs] = useState<string[]>([]);
  const [activeDays, setActiveDays] = useState('');
  const [paid, setPaid] = useState(false);
  const [audience, setAudience] = useState<number | null>(null);
  const [formError, setFormError] = useState<unknown>(null);

  const segment = () => ({
    ...(langs.length ? { langs } : {}),
    ...(activeDays ? { activeDays: Number(activeDays) } : {}),
  });

  async function preview() {
    setFormError(null);
    try {
      const res = await adminApi<{ count: number }>('POST', '/broadcasts/audience', segment());
      setAudience(res.count);
    } catch (e) {
      setFormError(e);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    const content: Record<string, { text: string; buttonText?: string; buttonUrl?: string }> = {};
    for (const lang of BROADCAST_LANGS) {
      if (!texts[lang]) continue;
      content[lang] = {
        text: texts[lang],
        ...(buttonText && buttonUrl ? { buttonText, buttonUrl } : {}),
      };
    }
    setFormError(null);
    try {
      await adminApi('POST', '/broadcasts', { name, content, segment: segment(), paid });
      setName('');
      setTexts({ uz: '', ru: '', en: '' });
      reload();
    } catch (e) {
      setFormError(e);
    }
  }

  return (
    <section className="stack admin-section">
      <h2>{tn('broadcasts')}</h2>
      <AdminError error={error ?? actionError} />
      <Table head={[t('name'), t('status'), t('mode'), t('scheduled'), '']}>
        {broadcastsPaged.rows.map((b) => (
          <tr key={b.id}>
            <td>
              <button className="link-button" onClick={() => setOpen(open === b.id ? null : b.id)}>
                {b.name}
              </button>
            </td>
            <td>{t(`statuses.${b.status}`)}</td>
            <td>{b.paid ? t('paid') : t('free')}</td>
            <td>{b.scheduledAt ? fmtDateTime(b.scheduledAt) : '—'}</td>
            <td>
              {canWrite && b.status === 'draft' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/start`, {}, true)}
                >
                  {t('start')}
                </button>
              )}
              {canWrite && b.status === 'sending' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/pause`)}
                >
                  {t('pause')}
                </button>
              )}
              {canWrite && b.status === 'paused' && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/resume`)}
                >
                  {t('resume')}
                </button>
              )}
              {canWrite && ['draft', 'scheduled', 'sending', 'paused'].includes(b.status) && (
                <button
                  className="link-button"
                  onClick={() => run('POST', `/broadcasts/${b.id}/cancel`)}
                >
                  {t('cancel')}
                </button>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...broadcastsPaged.pager} />

      {open && detail.data && (
        <section className="card stack" aria-label={t('report')}>
          <h3>{t('report')}</h3>
          <dl className="admin-kv">
            {Object.entries(detail.data.report).map(([key, value]) => (
              <div key={key}>
                <dt>{t(`reportKeys.${key}`)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {canWrite && (
        <Collapsible label={t('new')}>
          <form className="card stack" onSubmit={create}>
            <label>
              {t('name')}
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                maxLength={120}
              />
            </label>
            {BROADCAST_LANGS.map((lang) => (
              <label key={lang}>
                {t('text', { lang: lang.toUpperCase() })}
                <textarea
                  value={texts[lang]}
                  onChange={(e) => setTexts({ ...texts, [lang]: e.target.value })}
                  required={lang === 'uz'}
                  maxLength={900}
                  rows={3}
                />
              </label>
            ))}
            <label>
              {t('buttonText')}
              <input
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
                maxLength={40}
              />
            </label>
            <label>
              {t('buttonUrl')}
              <input
                value={buttonUrl}
                onChange={(e) => setButtonUrl(e.target.value)}
                placeholder="https://"
              />
            </label>
            <fieldset>
              <legend>{t('segmentLangs')}</legend>
              {BROADCAST_LANGS.map((lang) => (
                <label key={lang}>
                  <input
                    type="checkbox"
                    checked={langs.includes(lang)}
                    onChange={(e) =>
                      setLangs(
                        e.target.checked ? [...langs, lang] : langs.filter((l) => l !== lang),
                      )
                    }
                  />{' '}
                  {lang.toUpperCase()}
                </label>
              ))}
            </fieldset>
            <label>
              {t('activeDays')}
              <select value={activeDays} onChange={(e) => setActiveDays(e.target.value)}>
                <option value="">{t('anyActivity')}</option>
                <option value="7">{t('last7')}</option>
                <option value="30">{t('last30')}</option>
              </select>
            </label>
            <label>
              <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />{' '}
              {t('paidMode')}
            </label>
            <div>
              <button type="button" className="secondary" onClick={() => void preview()}>
                {t('preview')}
              </button>
              {audience !== null && (
                <span role="status"> {t('audience', { count: audience })}</span>
              )}
            </div>
            <AdminError error={formError} />
            <button type="submit">{t('save')}</button>
          </form>
        </Collapsible>
      )}
    </section>
  );
}
