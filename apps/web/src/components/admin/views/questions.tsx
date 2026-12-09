'use client';

import { useTranslations } from 'next-intl';
import { Collapsible } from '../admin-ui';
import { type FormEvent, useState } from 'react';
import { adminApi } from '@/lib/admin';
import { AdminError } from '../admin-error';
import { Pager, Table, useAction, useLoad } from '../admin-hooks';

export interface QuestionRow {
  id: string;
  groupKey: string;
  lang: string;
  section: string;
  season: string | null;
  text: string;
  status: string;
}

const LANGS = ['uz', 'ru', 'en'] as const;
const STATUS = ['active', 'draft', 'retired'] as const;
const SIZE = 25;
const emptyOptions = () => [0, 1, 2, 3].map(() => ({ emoji: '', label: '' }));

/** BIZ question editor: list with filters, create form (3 languages), status change, CSV import and export. */
export function Questions({ writable, seasons }: { writable: boolean; seasons: string[] }) {
  const t = useTranslations('admin.content.editor');
  const [page, setPage] = useState(0);
  const [lang, setLang] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const qs = new URLSearchParams({ limit: String(SIZE), offset: String(page * SIZE) });
  if (lang) qs.set('lang', lang);
  if (status) qs.set('status', status);
  if (search.trim().length > 0) qs.set('q', search.trim());
  const list = useLoad<{ total: number; items: QuestionRow[] }>(`/questions?${qs.toString()}`);
  const { run, error } = useAction(list.reload);
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / SIZE));

  return (
    <div className="stack">
      <h3>{t('title', { count: list.data?.total ?? 0 })}</h3>
      <AdminError error={list.error ?? error} />
      <div className="row">
        <select
          value={lang}
          onChange={(e) => (setLang(e.target.value), setPage(0))}
          aria-label={t('lang')}
        >
          <option value="">{t('allLangs')}</option>
          {LANGS.map((l) => (
            <option key={l} value={l}>
              {l.toUpperCase()}
            </option>
          ))}
        </select>
        <select
          value={status}
          onChange={(e) => (setStatus(e.target.value), setPage(0))}
          aria-label={t('status')}
        >
          <option value="">{t('allStatuses')}</option>
          {STATUS.map((s) => (
            <option key={s} value={s}>
              {t(`statuses.${s}`)}
            </option>
          ))}
        </select>
        <input
          type="search"
          value={search}
          placeholder={t('search')}
          maxLength={100}
          onChange={(e) => (setSearch(e.target.value), setPage(0))}
        />
        <a href="/api/v1/admin/questions-export.csv" download>
          {t('export')}
        </a>
      </div>
      <Table head={[t('lang'), t('section'), t('text'), t('status')]}>
        {(list.data?.items ?? []).map((q) => (
          <tr key={q.id}>
            <td>{q.lang}</td>
            <td>{q.section}</td>
            <td>{q.text}</td>
            <td>
              {writable ? (
                <select
                  value={q.status}
                  aria-label={t('status')}
                  onChange={(e) => run('PUT', `/questions/${q.id}`, { status: e.target.value })}
                >
                  {STATUS.map((s) => (
                    <option key={s} value={s}>
                      {t(`statuses.${s}`)}
                    </option>
                  ))}
                </select>
              ) : (
                t(`statuses.${q.status}`)
              )}
            </td>
          </tr>
        ))}
      </Table>
      <Pager page={page} pages={pages} setPage={setPage} />
      {writable && (
        <Collapsible label={t('create')}>
          <CreateForm seasons={seasons} onDone={list.reload} />
        </Collapsible>
      )}
      {writable && (
        <Collapsible label={t('import')}>
          <ImportCsv onDone={list.reload} />
        </Collapsible>
      )}
    </div>
  );
}

function CreateForm({ seasons, onDone }: { seasons: string[]; onDone: () => void }) {
  const t = useTranslations('admin.content.editor');
  const [section, setSection] = useState('daily');
  const [season, setSeason] = useState('');
  const [tr, setTr] = useState<
    Record<string, { text: string; options: { emoji: string; label: string }[] }>
  >(() => Object.fromEntries(LANGS.map((l) => [l, { text: '', options: emptyOptions() }])));
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setDone(false);
    const translations = LANGS.filter((l) => tr[l]!.text.trim()).map((l) => ({
      lang: l,
      text: tr[l]!.text.trim(),
      options: tr[l]!.options,
    }));
    try {
      await adminApi('POST', '/questions', {
        section,
        ...(season ? { seasonCode: season } : {}),
        translations,
      });
      setDone(true);
      setTr(Object.fromEntries(LANGS.map((l) => [l, { text: '', options: emptyOptions() }])));
      onDone();
    } catch (e) {
      setError(e);
    }
  }

  return (
    <form className="card stack" onSubmit={submit}>
      <p className="hint">{t('createHint')}</p>
      <AdminError error={error} />
      {done && <p role="status">{t('created')}</p>}
      <div className="row">
        <label>
          {t('section')}
          <input
            value={section}
            onChange={(e) => setSection(e.target.value)}
            required
            maxLength={32}
          />
        </label>
        <label>
          {t('season')}
          <select value={season} onChange={(e) => setSeason(e.target.value)}>
            <option value="">—</option>
            {seasons.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
      </div>
      {LANGS.map((l) => (
        <fieldset key={l} className="stack">
          <legend>{l.toUpperCase()}</legend>
          <input
            value={tr[l]!.text}
            placeholder={t('questionText')}
            minLength={3}
            maxLength={200}
            onChange={(e) => setTr({ ...tr, [l]: { ...tr[l]!, text: e.target.value } })}
          />
          {tr[l]!.text.trim() && (
            <div className="stack">
              {tr[l]!.options.map((o, i) => (
                <div className="row" key={i}>
                  <input
                    value={o.emoji}
                    placeholder="😀"
                    aria-label={t('emoji')}
                    size={4}
                    maxLength={8}
                    required
                    onChange={(e) => {
                      const options = tr[l]!.options.map((x, j) =>
                        j === i ? { ...x, emoji: e.target.value } : x,
                      );
                      setTr({ ...tr, [l]: { ...tr[l]!, options } });
                    }}
                  />
                  <input
                    value={o.label}
                    placeholder={t('option', { n: i + 1 })}
                    maxLength={40}
                    required
                    onChange={(e) => {
                      const options = tr[l]!.options.map((x, j) =>
                        j === i ? { ...x, label: e.target.value } : x,
                      );
                      setTr({ ...tr, [l]: { ...tr[l]!, options } });
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </fieldset>
      ))}
      <button type="submit" disabled={!LANGS.some((l) => tr[l]!.text.trim())}>
        {t('save')}
      </button>
    </form>
  );
}

interface ImportResult {
  rows: number;
  errors: { line: number; reason: string }[];
  applied: boolean;
}

function ImportCsv({ onDone }: { onDone: () => void }) {
  const t = useTranslations('admin.content.editor');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function send(dryRun: boolean) {
    setError(null);
    try {
      const r = await adminApi<ImportResult>('POST', '/questions/import', { csv, dryRun });
      setResult(r);
      if (r.applied) {
        setCsv('');
        onDone();
      }
    } catch (e) {
      setError(e);
    }
  }

  return (
    <div className="card stack">
      <p className="hint">{t('importHint')}</p>
      <AdminError error={error} />
      <input
        type="file"
        accept=".csv,text/csv"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (file) {
            setCsv(await file.text());
            setResult(null);
          }
        }}
      />
      <div className="row">
        <button type="button" className="secondary" disabled={!csv} onClick={() => send(true)}>
          {t('check')}
        </button>
        <button
          type="button"
          disabled={!csv || !result || result.errors.length > 0}
          onClick={() => send(false)}
        >
          {t('apply')}
        </button>
      </div>
      {result && !result.applied && (
        <p role="status">
          {result.errors.length === 0
            ? t('importOk', { rows: result.rows })
            : t('importErrors', { count: result.errors.length })}
        </p>
      )}
      {result && result.applied && <p role="status">{t('imported', { rows: result.rows })}</p>}
      {result && result.errors.length > 0 && (
        <ul>
          {result.errors.slice(0, 20).map((e) => (
            <li key={`${e.line}-${e.reason}`}>
              {t('line', { line: e.line })}: {e.reason}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
