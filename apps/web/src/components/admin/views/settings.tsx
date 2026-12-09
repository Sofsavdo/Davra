'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useState } from 'react';
import { can } from '@/lib/admin';
import { Table, useAction, useLoad } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { SubTabs } from '../admin-ui';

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

const GROUPS: [string, string[]][] = [
  ['platform', ['platform.']],
  ['letters', ['letters.']],
  ['moderation', ['moderation.', 'fraud.']],
  ['prizes', ['prizes.', 'referral.']],
  ['rec', ['rec.']],
  ['broadcast', ['broadcast.']],
  ['ads', ['adnet.', 'instagram.']],
  ['game', ['regions.', 'rooms.', 'milestones.', 'channel_posts.', 'xp.']],
];
const groupOf = (key: string) =>
  GROUPS.find(([, prefixes]) => prefixes.some((p) => key.startsWith(p)))?.[0] ?? 'other';
const labelKey = (key: string) => `labels.${key.replace(/\./g, '_')}`;

export function Settings() {
  const t = useTranslations('admin.settings');
  const { me } = useAdmin();
  const settings = useLoad<SettingRow[]>('/settings');
  const translations = useLoad<TranslationRow[]>('/translations');
  const reloadAll = useCallback(() => {
    settings.reload();
    translations.reload();
  }, [settings, translations]);
  const { run, error, busy } = useAction(reloadAll);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [tr, setTr] = useState({ lang: 'uz', key: '', value: '' });
  const writable = can(me, 'settings.write');

  const save = async (s: SettingRow) => {
    const raw = drafts[s.key] ?? String(s.value ?? '');
    // Integer settings must reach the API as numbers; a string is rejected as SETTING_INVALID.
    const value = s.type === 'int' ? Number(raw.trim()) : raw;
    if (s.type === 'int' && !Number.isInteger(value)) return;
    if (await run('PUT', `/settings/${s.key}`, { value })) {
      setDrafts((d) => {
        const next = { ...d };
        delete next[s.key];
        return next;
      });
    }
  };

  const rows = settings.data ?? [];
  const groups = [...GROUPS.map(([g]) => g), 'other']
    .map((g) => ({ g, items: rows.filter((r) => groupOf(r.key) === g) }))
    .filter((x) => x.items.length > 0);

  const settingsTab = (items: SettingRow[]) => (
    <div className="card">
      {items.map((s) => {
        const draft = drafts[s.key];
        const dirty = draft !== undefined && draft !== String(s.value ?? '');
        const changed = String(s.value ?? '') !== String(s.default ?? '');
        return (
          <div className="admin-setting" key={s.key} data-testid={`setting-${s.key}`}>
            <div className="admin-setting-text">
              <strong>{t.has(labelKey(s.key)) ? t(labelKey(s.key)) : s.description}</strong>
              <code>{s.key}</code>
              {changed && (
                <span className="changed">
                  {t('changedFrom', { value: String(s.default ?? '—') })}
                </span>
              )}
            </div>
            <input
              value={draft ?? String(s.value ?? '')}
              inputMode={s.type === 'int' ? 'numeric' : undefined}
              onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && writable && dirty) void save(s);
              }}
              aria-label={s.key}
              disabled={!writable}
            />
            {writable ? (
              <button
                type="button"
                className={dirty ? 'button primary' : 'button secondary'}
                disabled={!dirty || busy}
                onClick={() => void save(s)}
              >
                {t('save')}
              </button>
            ) : (
              <span />
            )}
          </div>
        );
      })}
    </div>
  );

  const translationsTab = (
    <>
      <p className="hint">{t('translationsHint')}</p>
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
          <button className="button secondary" disabled={busy}>
            {t('save')}
          </button>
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
    </>
  );

  return (
    <section className="stack admin-section">
      <h2>{t('title')}</h2>
      <AdminError error={settings.error ?? translations.error ?? error} />
      {settings.data && (
        <SubTabs
          tabs={[
            ...groups.map(({ g, items }) => ({
              id: g,
              label: t(`groups.${g}`),
              badge: items.length,
              content: settingsTab(items),
            })),
            { id: 'translations', label: t('translations'), content: translationsTab },
          ]}
        />
      )}
    </section>
  );
}
