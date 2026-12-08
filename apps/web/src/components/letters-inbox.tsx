'use client';

import { Lock, MailOpen, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { quizWebLink } from '@/lib/biz';
import { formatDateTime } from '@/lib/dates';
import { type Inbox, type InboxLetter, type LetterBox, lettersApi } from '@/lib/letters';
import { fetchQuery, invalidate, useQuery, useScreenReady } from '@/lib/query';
import { ErrorText } from './error-text';
import { ReportMenu } from './report-menu';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

const BOX_KEY = 'letters.box';
const INBOX_KEY = 'letters.inbox';

/** Days, hours, minutes, seconds until `target`; ticks every second with fixed-width digits. */
function useCountdown(target: string | undefined) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const left = Math.max(0, (target ? new Date(target).getTime() : now) - now);
  const s = Math.floor(left / 1000);
  return {
    left,
    d: Math.floor(s / 86400),
    h: Math.floor(s / 3600) % 24,
    m: Math.floor(s / 60) % 60,
    s: s % 60,
  };
}

/** The app-wide letter day: one countdown for everyone, so the wait itself is the event. */
function LetterDay({ inbox }: { inbox: Inbox }) {
  const t = useTranslations('letters');
  const locale = useLocale();
  const c = useCountdown(inbox.nextOpenAt);
  const waiting = inbox.letters.filter((l) => l.state !== 'open').length;
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    <section className="letter-day" data-testid="letters-hero">
      <div className="ld-seal" aria-hidden="true">
        <img src="/art/letters.webp" alt="" width={132} height={132} />
      </div>
      <h1>{t('dayTitle')}</h1>
      <p className="ld-date">
        {t('dayText', { date: formatDateTime(new Date(inbox.nextOpenAt), locale) })}
      </p>
      <div className="ld-count" role="timer" aria-live="off" data-testid="letter-day-countdown">
        {(
          [
            ['d', c.d],
            ['h', c.h],
            ['m', c.m],
            ['s', c.s],
          ] as const
        ).map(([unit, value]) => (
          <span key={unit}>
            <b>{unit === 'd' ? value : pad(value)}</b>
            <small>{t(`units.${unit}`)}</small>
          </span>
        ))}
      </div>
      <p className="ld-waiting">{t('waiting', { count: waiting })}</p>
    </section>
  );
}

/** A locked letter: revealed words in clear, the rest as sealed tiles. */
function LockedWords({ letter }: { letter: InboxLetter }) {
  const t = useTranslations('letters');
  const words = letter.words ?? [];
  const open = words.filter((w) => w !== null).length;
  return (
    <>
      <p className="sealed-words" data-testid="letter-words">
        {words.map((w, i) =>
          w === null ? (
            <span key={i} className="sealed" aria-hidden="true" />
          ) : (
            <span key={i} className="revealed">
              {w}
            </span>
          ),
        )}
      </p>
      <p className="hint">
        <Lock size={13} aria-hidden="true" /> {t('wordsOpen', { open, total: words.length })} ·{' '}
        {t('guessHint')}
      </p>
    </>
  );
}

/** Letter box owner screen (TZ 4.2): the letter day, who may write, the inbox with locked words. */
export function LettersInbox() {
  const t = useTranslations('letters');
  const { status, me, authReady } = useSession();
  const enabled = status === 'signed-in' && authReady;
  const box = useQuery<LetterBox>(BOX_KEY, () => lettersApi.mine(), { enabled }).data;
  const inbox = useQuery<Inbox>(INBOX_KEY, () => lettersApi.inbox(), { enabled }).data;
  const ready = useScreenReady([BOX_KEY, INBOX_KEY]);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const reload = () => {
    invalidate(INBOX_KEY);
    return fetchQuery(INBOX_KEY, () => lettersApi.inbox()).catch(setError);
  };

  async function saveSetting(next: { signedOnly: boolean; telegramOnly: boolean }) {
    setError(null);
    setSaved(false);
    try {
      await fetchQuery(BOX_KEY, () => lettersApi.update(next));
      setSaved(true);
    } catch (e) {
      setError(e);
    }
  }

  async function copyLink() {
    if (!box) return;
    const link = quizWebLink(window.location.origin, box.publicId, me?.publicId, 'other').replace(
      '/q/',
      '/l/',
    );
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    void lettersApi.shareEvent({ objectId: box.publicId, event: 'share', ref: me?.publicId });
    setCopied(true);
  }

  if (status === 'anonymous') {
    return (
      <section className="card stack">
        <p>{t('needProfile')}</p>
        <Link className="button primary" href="/start">
          {t('createProfile')}
        </Link>
      </section>
    );
  }
  if (status === 'loading' || !ready || !inbox) {
    return <PageSkeleton />;
  }

  return (
    <div className="stack" data-testid="letters-inbox">
      <LetterDay inbox={inbox} />
      {box && (
        <button type="button" className="primary" onClick={() => void copyLink()}>
          <Share2 size={18} aria-hidden="true" /> {copied ? t('linkCopied') : t('copyLink')}
        </button>
      )}
      {box?.filteredMode && <p className="hint">{t('filteredMode')}</p>}

      <section className="stack">
        {inbox.letters.length === 0 && (
          <div className="empty-state" data-testid="letters-empty">
            <MailOpen size={36} aria-hidden="true" />
            <p className="hint">{t('empty')}</p>
          </div>
        )}
        {inbox.letters.map((letter) => (
          <article
            key={letter.id}
            className={`letter-card ${letter.state === 'open' ? 'open' : 'locked'}`}
            data-testid="letter"
          >
            {letter.state === 'open' ? (
              <>
                <p data-testid="letter-text">{letter.body}</p>
                <p className="hint">
                  {letter.anonymous
                    ? t('fromAnonymous')
                    : t('fromName', { name: letter.authorName ?? '' })}
                </p>
              </>
            ) : (
              <LockedWords letter={letter} />
            )}
            <div className="letter-actions">
              <ReportMenu
                onReport={(reason) => lettersApi.report(letter.id, reason)}
                onBlock={async () => {
                  await lettersApi.blockAuthor(letter.id);
                  await reload();
                }}
              />
              <button
                type="button"
                className="link"
                onClick={() => void lettersApi.remove(letter.id).then(reload)}
              >
                {t('remove')}
              </button>
            </div>
          </article>
        ))}
      </section>

      {box && (
        <section className="card stack settings-card">
          <h2>{t('whoMayWrite')}</h2>
          <label className="switch-row">
            <span>{t('signedOnly')}</span>
            <input
              type="checkbox"
              role="switch"
              checked={box.signedOnly}
              onChange={(e) =>
                void saveSetting({ signedOnly: e.target.checked, telegramOnly: box.telegramOnly })
              }
            />
          </label>
          <label className="switch-row">
            <span>{t('telegramOnly')}</span>
            <input
              type="checkbox"
              role="switch"
              checked={box.telegramOnly}
              onChange={(e) =>
                void saveSetting({ signedOnly: box.signedOnly, telegramOnly: e.target.checked })
              }
            />
          </label>
          {saved && (
            <p className="hint" role="status">
              {t('saved')}
            </p>
          )}
        </section>
      )}
      <ErrorText error={error} />
    </div>
  );
}
