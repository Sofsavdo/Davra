'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { type GateChannel, gateApi } from '@/lib/gate';
import { currentTelegramWebApp } from '@/lib/telegram';

/**
 * Channel gate (TZ 5.1): shown only in the Mini App, only before creating own content.
 * Any technical failure lets the user through (fail-open).
 */
export function GateStep({ channels, onDone }: { channels: GateChannel[]; onDone(): void }) {
  const t = useTranslations('gate');
  const [open, setOpen] = useState(channels.filter((c) => !c.passed));
  const [pending, setPending] = useState(false);
  const [notYet, setNotYet] = useState(false);

  function link(channel: string) {
    const url = `https://t.me/${channel.replace(/^@/, '')}`;
    const app = currentTelegramWebApp();
    if (app) app.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener');
  }

  async function verify() {
    setPending(true);
    setNotYet(false);
    try {
      const results = await Promise.all(
        open.map(async (c) => ({ c, passed: (await gateApi.check(c.campaignId)).passed })),
      );
      const left = results.filter((r) => !r.passed).map((r) => r.c);
      setOpen(left);
      if (left.length === 0) onDone();
      else setNotYet(true);
    } catch {
      onDone();
    } finally {
      setPending(false);
    }
  }

  return (
    <section className="card stack">
      <h2>{t('title')}</h2>
      <p>{t('hint')}</p>
      {open.map((c) => (
        <button
          key={c.campaignId}
          type="button"
          className="secondary"
          onClick={() => link(c.channel)}
        >
          {t('open', { channel: c.channel })}
        </button>
      ))}
      {notYet && <p role="status">{t('notYet')}</p>}
      <button type="button" disabled={pending} onClick={() => void verify()}>
        {t('check')}
      </button>
      <p className="muted">{t('free')}</p>
    </section>
  );
}
