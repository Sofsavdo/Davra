'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { adminApi, can } from '@/lib/admin';
import { Pager, Table, useAction, useLoad, usePaged } from '../admin-hooks';
import { useAdmin } from '../admin-context';
import { AdminError } from '../admin-error';
import { PrizeEdit } from './prize-edit';
import { PrizeSellzen } from './prize-sellzen';
import { PrizeVouchers } from './prize-vouchers';
import { TotpHint, Collapsible } from '../admin-ui';

// prizes (TZ 6, 8.2.9)

interface PrizeRow {
  id: string;
  code: string;
  name: string;
  sponsorName: string;
  validityDays: number;
  active: boolean;
  limitMode: string;
  total: number;
  remaining: number;
}

const stockOf = (items: PrizeRow[] | undefined, id: string): string => {
  const p = items?.find((x) => x.id === id);
  return p ? `${p.remaining}/${p.total}` : '';
};

export function Prizes() {
  const t = useTranslations('admin.prizes');
  const tn = useTranslations('admin.nav');
  const { me } = useAdmin();
  const canWrite = can(me, 'prizes.write');
  const canImport = can(me, 'vouchers.import');
  const prizes = useLoad<{ items: PrizeRow[] }>('/prizes');
  const prizesPaged = usePaged(prizes.data?.items ?? []);
  const sponsors = useLoad<{ id: string; name: string }[]>(
    canWrite && can(me, 'sponsors.read') ? '/sponsors' : null,
  );
  const { run, error: actionError } = useAction(prizes.reload);
  const [selected, setSelected] = useState<string | null>(null);
  const [limit, setLimit] = useState('');
  const [csv, setCsv] = useState('');
  const [filename, setFilename] = useState('');
  const [importResult, setImportResult] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [form, setForm] = useState({ sponsorId: '', code: '', name: '', validityDays: '30' });

  const { totp, takeTotp } = useAdmin();
  const [importError, setImportError] = useState<unknown>(null);

  const doImport = async () => {
    if (!selected) return;
    setImportResult(null);
    try {
      const result = await adminApi<{ imported: number; duplicates: number; invalid: number }>(
        'POST',
        `/prizes/${selected}/vouchers/import`,
        { filename, csv },
        totp,
      );
      takeTotp();
      setImportResult(t('importResult', result));
      setCsv('');
      prizes.reload();
    } catch (e) {
      takeTotp();
      setImportError(e);
    }
  };

  return (
    <section className="stack admin-section">
      <h2>{tn('prizes')}</h2>
      <AdminError error={prizes.error ?? actionError ?? importError} />
      <Table
        head={[t('name'), t('sponsor'), t('stock'), t('validity'), t('limitMode'), t('status'), '']}
      >
        {prizesPaged.rows.map((p) => (
          <tr key={p.id}>
            <td>
              {p.name} <small>({p.code})</small>
            </td>
            <td>{p.sponsorName}</td>
            <td>
              {p.remaining} / {p.total}
            </td>
            <td>{t('days', { count: p.validityDays })}</td>
            <td>{t(`modes.${p.limitMode}`)}</td>
            <td>{p.active ? t('active') : t('inactive')}</td>
            <td>
              <button
                className="link-button"
                onClick={() => setSelected(selected === p.id ? null : p.id)}
              >
                {t('manage')}
              </button>
            </td>
          </tr>
        ))}
      </Table>
      <Pager {...prizesPaged.pager} />

      {selected && (
        <div className="card stack">
          <h3>{t('manage')}</h3>
          {canWrite && <PrizeEdit prizeId={selected} onSaved={prizes.reload} />}
          {canWrite && <PrizeSellzen prizeId={selected} onChanged={prizes.reload} />}
          <PrizeVouchers
            // Reload the list whenever the stock changes (import, return, revoke).
            key={`${selected}-${stockOf(prizes.data?.items, selected)}`}
            prizeId={selected}
            onChanged={prizes.reload}
          />
          {canWrite && (
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  await run('POST', `/prizes/${selected}/daily-limit`, {
                    dailyLimit: Number(limit),
                  })
                )
                  setLimit('');
              }}
            >
              <label>
                {t('todayLimit')}
                <input
                  inputMode="numeric"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value.replace(/\D/g, ''))}
                  required
                />
              </label>
              <button type="submit">{t('confirmLimit')}</button>
            </form>
          )}
          {canWrite && (
            <div className="stack">
              <p className="hint">{t('webhookHint')}</p>
              <TotpHint>{t('needsCode')}</TotpHint>
              <button
                type="button"
                onClick={async () => {
                  setSecret(null);
                  try {
                    const res = await adminApi<{ secret: string }>(
                      'POST',
                      `/prizes/${selected}/webhook-secret`,
                      undefined,
                      totp,
                    );
                    takeTotp();
                    setSecret(res.secret);
                  } catch (e) {
                    takeTotp();
                    setImportError(e);
                  }
                }}
              >
                {t('webhookSecret')}
              </button>
              {secret && (
                <p role="status">
                  {t('webhookShown')} <code>{secret}</code>
                </p>
              )}
            </div>
          )}
          {canImport && (
            <div className="stack">
              <p className="hint">{t('importHint')}</p>
              <TotpHint>{t('needsCode')}</TotpHint>
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                aria-label={t('csvFile')}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setFilename(file.name);
                  setCsv(await file.text());
                }}
              />
              <button type="button" disabled={!csv} onClick={doImport}>
                {t('import')}
              </button>
              {importResult && <p role="status">{importResult}</p>}
            </div>
          )}
        </div>
      )}

      {canWrite && (
        <Collapsible label={t('create')}>
          <form
            className="card stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await run('POST', '/prizes', {
                sponsorId: form.sponsorId,
                code: form.code,
                name: form.name,
                validityDays: Number(form.validityDays),
              });
              if (ok) setForm({ sponsorId: '', code: '', name: '', validityDays: '30' });
            }}
          >
            <label>
              {t('sponsor')}
              <select
                value={form.sponsorId}
                onChange={(e) => setForm({ ...form, sponsorId: e.target.value })}
                required
              >
                <option value="">—</option>
                {(sponsors.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('code')}
              <input
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })}
                pattern="[a-z0-9_-]{2,32}"
                required
              />
            </label>
            <label>
              {t('name')}
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                minLength={2}
                maxLength={120}
                required
              />
            </label>
            <label>
              {t('validity')}
              <input
                inputMode="numeric"
                value={form.validityDays}
                onChange={(e) =>
                  setForm({ ...form, validityDays: e.target.value.replace(/\D/g, '') })
                }
                required
              />
            </label>
            <button type="submit">{t('create')}</button>
          </form>
        </Collapsible>
      )}
    </section>
  );
}
