'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { can } from '@/lib/admin';
import { Table, useAction, useLoad } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';

// settings

interface SettingRow {
  key: string;
  description: string;
  type: string;
  value: unknown;
  default: unknown;
}

interface TranslationRow {
  lang: string;
  key: string;
  value: string;
}

export function Settings() {
  const t = useTranslations('admin.settings');
  const { me } = useAdmin();
  const settings = useLoad<SettingRow[]>('/settings');
  const translations = useLoad<TranslationRow[]>('/translations');
  const reloadAll = useCallback(() => {
    settings.reload();
    translations.reload();
  }, [settings, translations]);
  const { run, error } = useAction(reloadAll);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [tr, setTr] = useState({ lang: 'uz', key: '', value: '' });

  return (
    <section className="stack">
      <h2>{t('title')}</h2>
      <AdminError error={settings.error ?? translations.error ?? error} />
      <Table head={[t('key'), t('description'), t('value'), '']}>
        {(settings.data ?? []).map((s) => (
          <tr key={s.key}>
            <td>{s.key}</td>
            <td>{s.description}</td>
            <td>
              <input
                value={drafts[s.key] ?? String(s.value)}
                onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}
                aria-label={s.key}
                disabled={!can(me, 'settings.write')}
              />
            </td>
            <td>
              {can(me, 'settings.write') ? (
                <button
                  className="link-button"
                  onClick={() =>
                    run('PUT', `/settings/${s.key}`, {
                      value: s.type === 'number' ? Number(drafts[s.key] ?? s.value) : drafts[s.key],
                    })
                  }
                >
                  {t('save')}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>

      <h3>{t('translations')}</h3>
      {can(me, 'translations.write') ? (
        <form
          className="inline"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await run('PUT', '/translations', tr)) setTr({ ...tr, key: '', value: '' });
          }}
        >
          <select value={tr.lang} onChange={(e) => setTr({ ...tr, lang: e.target.value })}>
            <option value="uz">uz</option>
            <option value="ru">ru</option>
            <option value="en">en</option>
          </select>
          <input
            value={tr.key}
            onChange={(e) => setTr({ ...tr, key: e.target.value })}
            placeholder={t('key')}
            aria-label={t('key')}
            required
          />
          <input
            value={tr.value}
            onChange={(e) => setTr({ ...tr, value: e.target.value })}
            placeholder={t('value')}
            aria-label={t('value')}
            required
          />
          <button className="button secondary">{t('save')}</button>
        </form>
      ) : null}
      <Table head={['', t('key'), t('value'), '']}>
        {(translations.data ?? []).map((r) => (
          <tr key={`${r.lang}:${r.key}`}>
            <td>{r.lang}</td>
            <td>{r.key}</td>
            <td>{r.value}</td>
            <td>
              {can(me, 'translations.write') ? (
                <button
                  className="link-button danger"
                  onClick={() => run('DELETE', '/translations', { lang: r.lang, key: r.key })}
                >
                  {t('reset')}
                </button>
              ) : null}
            </td>
          </tr>
        ))}
      </Table>
    </section>
  );
}
