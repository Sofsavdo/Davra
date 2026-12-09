'use client';

import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { adminApi } from '@/lib/admin';
import { AdminError } from '../admin-error';
import { Table, useAction, useLoad } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { Collapsible } from '../admin-ui';
import { can } from '@/lib/admin';

interface ImportResult {
  rows: number;
  errors: { line: number; reason: string }[];
  applied: boolean;
}

/** A CSV file goes to `/<bank>/import`: check first (dry run), then apply. */
function BankImport({
  bank,
  hint,
  onDone,
}: {
  bank: 'blitz' | 'words';
  hint: string;
  onDone(): void;
}) {
  const t = useTranslations('admin.content.banks');
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function send(dryRun: boolean) {
    setError(null);
    try {
      const r = await adminApi<ImportResult>('POST', `/${bank}/import`, { csv, dryRun });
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
    <div className="card stack" data-testid={`bank-import-${bank}`}>
      <p className="hint">{hint}</p>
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
          disabled={!csv || !result || result.errors.length > 0 || result.applied}
          onClick={() => send(false)}
        >
          {t('apply')}
        </button>
      </div>
      {result && (
        <p role="status">
          {result.applied
            ? t('imported', { rows: result.rows })
            : result.errors.length === 0
              ? t('importOk', { rows: result.rows })
              : t('importErrors', { count: result.errors.length })}
        </p>
      )}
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

/** Question banks of the quick games: how many items each language has, and CSV import (TZ 8.2.3). */
export function Banks({ writable }: { writable: boolean }) {
  const t = useTranslations('admin.content.banks');
  const blitz = useLoad<{ counts: { category: string; lang: string; count: number }[] }>(
    '/blitz/stats',
  );
  const words = useLoad<{
    words: { lang: string; count: number }[];
    pairs: { from: string; to: string; count: number }[];
  }>('/words/stats');
  return (
    <div className="stack">
      <AdminError error={blitz.error ?? words.error} />
      <h3>{t('blitz')}</h3>
      <Table head={[t('category'), t('lang'), t('count')]}>
        {(blitz.data?.counts ?? []).map((c) => (
          <tr key={`${c.category}-${c.lang}`}>
            <td>{c.category}</td>
            <td>{c.lang}</td>
            <td>{c.count}</td>
          </tr>
        ))}
      </Table>
      {writable && (
        <Collapsible label={t('importBlitz')}>
          <BankImport bank="blitz" hint={t('hintBlitz')} onDone={blitz.reload} />
        </Collapsible>
      )}
      <h3>{t('words')}</h3>
      <Table head={[t('kind'), t('count')]}>
        {(words.data?.words ?? []).map((w) => (
          <tr key={`w-${w.lang}`}>
            <td>{t('dictionary', { lang: w.lang })}</td>
            <td>{w.count}</td>
          </tr>
        ))}
        {(words.data?.pairs ?? []).map((p) => (
          <tr key={`p-${p.from}-${p.to}`}>
            <td>{t('pairs', { from: p.from, to: p.to })}</td>
            <td>{p.count}</td>
          </tr>
        ))}
      </Table>
      {writable && (
        <Collapsible label={t('importWords')}>
          <BankImport bank="words" hint={t('hintWords')} onDone={words.reload} />
        </Collapsible>
      )}
    </div>
  );
}

interface TemplateRow {
  code: string;
  kind: string;
  names: Record<string, string>;
  style: Record<string, unknown>;
  unlock: { type: string } & Record<string, unknown>;
  seasonCode: string | null;
  sort: number;
  active: boolean;
}

function TemplateEditor({
  row,
  run,
  onClose,
}: {
  row: TemplateRow;
  run: ReturnType<typeof useAction>['run'];
  onClose(): void;
}) {
  const t = useTranslations('admin.content.cards');
  const [names, setNames] = useState({ uz: '', ru: '', en: '', ...row.names });
  const [sort, setSort] = useState(String(row.sort));
  const [season, setSeason] = useState(row.seasonCode ?? '');
  const [active, setActive] = useState(row.active);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run('PUT', `/cards/templates/${row.code}`, {
      kind: row.kind,
      names,
      style: row.style,
      unlock: row.unlock,
      seasonCode: season.trim() || undefined,
      sort: Number(sort) || 0,
      active,
    });
    if (ok) onClose();
  }

  return (
    <form className="card stack" onSubmit={(e) => void submit(e)} data-testid="card-form">
      <strong>{row.code}</strong>
      {(['uz', 'ru', 'en'] as const).map((l) => (
        <label key={l}>
          {t('name', { lang: l })}
          <input
            value={names[l]}
            maxLength={60}
            required
            onChange={(e) => setNames((n) => ({ ...n, [l]: e.target.value }))}
          />
        </label>
      ))}
      <label>
        {t('season')}
        <input value={season} onChange={(e) => setSeason(e.target.value)} />
      </label>
      <label>
        {t('sort')}
        <input
          type="number"
          min={0}
          max={10000}
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        />
      </label>
      <label>
        <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
        {t('active')}
      </label>
      <div className="admin-toolbar">
        <button className="button primary" type="submit">
          {t('save')}
        </button>
        <button type="button" className="button secondary" onClick={onClose}>
          {t('cancel')}
        </button>
      </div>
    </form>
  );
}

/** Card templates (TZ 4.3, 8.2): rename, reorder, tie to a season, switch on and off. */
export function CardTemplates() {
  const t = useTranslations('admin.content.cards');
  const { me } = useAdmin();
  const list = useLoad<TemplateRow[]>('/cards/templates');
  const { run, error, busy } = useAction(list.reload);
  const [editing, setEditing] = useState<TemplateRow | null>(null);
  const writable = can(me, 'content.write');
  return (
    <div className="stack">
      <p className="hint">{t('intro')}</p>
      <AdminError error={list.error ?? error} />
      {editing && (
        <TemplateEditor
          key={editing.code}
          row={editing}
          run={run}
          onClose={() => setEditing(null)}
        />
      )}
      <Table head={[t('code'), t('kind'), t('unlock'), t('season'), t('sort'), t('state'), '']}>
        {(list.data ?? []).map((r) => (
          <tr key={r.code} data-testid={`card-row-${r.code}`}>
            <td>
              <strong>{r.names.uz ?? r.code}</strong> <small className="hint">{r.code}</small>
            </td>
            <td>{r.kind}</td>
            <td>{r.unlock.type}</td>
            <td>{r.seasonCode ?? '—'}</td>
            <td>{r.sort}</td>
            <td>
              <span className={r.active ? 'chip success' : 'chip muted'}>
                {r.active ? t('on') : t('off')}
              </span>
            </td>
            <td>
              {writable && (
                <>
                  <button className="link-button" onClick={() => setEditing(r)}>
                    {t('edit')}
                  </button>{' '}
                  <button
                    className="link-button"
                    disabled={busy}
                    onClick={() =>
                      run('PUT', `/cards/templates/${r.code}`, {
                        kind: r.kind,
                        names: r.names,
                        style: r.style,
                        unlock: r.unlock,
                        seasonCode: r.seasonCode ?? undefined,
                        sort: r.sort,
                        active: !r.active,
                      })
                    }
                  >
                    {r.active ? t('switchOff') : t('switchOn')}
                  </button>
                </>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </div>
  );
}
