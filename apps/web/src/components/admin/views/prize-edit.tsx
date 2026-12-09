'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useAction, useLoad } from '../admin-hooks';
import { AdminError } from '../admin-error';

interface PrizeDetail {
  id: string;
  sponsorId: string;
  code: string;
  name: string;
  kind: string;
  validityDays: number;
  active: boolean;
  reviewRequired: boolean;
  limitMode: 'auto' | 'manual';
  kCoef: number;
  dailyMin: number;
  dailyMax: number;
  deepLinkTemplate: string | null;
  endsOn: string | null;
}

/** Loads the prize, then shows the form; the form owns its draft state (no effect-driven copying). */
export function PrizeEdit({ prizeId, onSaved }: { prizeId: string; onSaved: () => void }) {
  const detail = useLoad<PrizeDetail>(`/prizes/${prizeId}`);
  if (!detail.data) return <AdminError error={detail.error} />;
  return (
    <PrizeEditForm
      key={detail.data.id}
      initial={detail.data}
      onSaved={() => {
        detail.reload();
        onSaved();
      }}
    />
  );
}

function PrizeEditForm({ initial, onSaved }: { initial: PrizeDetail; onSaved: () => void }) {
  const t = useTranslations('admin.prizes');
  const prizeId = initial.id;
  const { run, error } = useAction(onSaved);
  const [form, setForm] = useState<PrizeDetail>(initial);
  const set = <K extends keyof PrizeDetail>(key: K, value: PrizeDetail[K]) =>
    setForm({ ...form, [key]: value });
  const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0;

  return (
    <form
      className="stack admin-form-grid"
      onSubmit={async (e) => {
        e.preventDefault();
        await run('PUT', `/prizes/${prizeId}`, {
          sponsorId: form.sponsorId,
          code: form.code,
          name: form.name,
          kind: form.kind,
          validityDays: form.validityDays,
          active: form.active,
          reviewRequired: form.reviewRequired,
          limitMode: form.limitMode,
          kCoef: form.kCoef,
          dailyMin: form.dailyMin,
          dailyMax: form.dailyMax,
          ...(form.deepLinkTemplate ? { deepLinkTemplate: form.deepLinkTemplate } : {}),
          ...(form.endsOn ? { endsOn: form.endsOn } : {}),
        });
      }}
    >
      <AdminError error={error} />
      <h4>{t('edit')}</h4>
      <label>
        {t('name')}
        <input
          value={form.name}
          onChange={(e) => set('name', e.target.value)}
          minLength={2}
          required
        />
      </label>
      <label>
        {t('validity')}
        <input
          inputMode="numeric"
          value={form.validityDays}
          onChange={(e) => set('validityDays', num(e.target.value))}
        />
      </label>
      <label>
        {t('limitMode')}
        <select
          value={form.limitMode}
          onChange={(e) => set('limitMode', e.target.value as 'auto' | 'manual')}
        >
          <option value="auto">{t('modes.auto')}</option>
          <option value="manual">{t('modes.manual')}</option>
        </select>
      </label>
      <label>
        {t('kCoef')}
        <input
          inputMode="decimal"
          value={form.kCoef}
          onChange={(e) => set('kCoef', num(e.target.value))}
        />
      </label>
      <label>
        {t('dailyMin')}
        <input
          inputMode="numeric"
          value={form.dailyMin}
          onChange={(e) => set('dailyMin', num(e.target.value))}
        />
      </label>
      <label>
        {t('dailyMax')}
        <input
          inputMode="numeric"
          value={form.dailyMax}
          onChange={(e) => set('dailyMax', num(e.target.value))}
        />
      </label>
      <label>
        {t('deepLink', { code: '{code}' })}
        <input
          value={form.deepLinkTemplate ?? ''}
          onChange={(e) => set('deepLinkTemplate', e.target.value || null)}
          placeholder="https://sellzen.uz/activate?code={code}"
        />
      </label>
      <label>
        <input
          type="checkbox"
          checked={form.active}
          onChange={(e) => set('active', e.target.checked)}
        />{' '}
        {t('active')}
      </label>
      <label>
        <input
          type="checkbox"
          checked={form.reviewRequired}
          onChange={(e) => set('reviewRequired', e.target.checked)}
        />{' '}
        {t('reviewRequired')}
      </label>
      <button type="submit">{t('save')}</button>
    </form>
  );
}
