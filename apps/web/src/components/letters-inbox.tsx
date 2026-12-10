'use client';

import { Lock, MailOpen, Share2, Sparkles } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { botLink } from '@/lib/share-link';
import { formatDateTime } from '@/lib/dates';
import { type Inbox, type InboxLetter, type LetterBox, lettersApi } from '@/lib/letters';
import { fetchQuery, invalidate, useQuery, useScreenReady } from '@/lib/query';
import { ErrorText } from './error-text';
import { ReportMenu } from './report-menu';
import { useSession } from './session-provider';
import { PageSkeleton } from './page-skeleton';

const BOX_KEY = 'letters.box';
const INBOX_KEY = 'letters.inbox';

const SEEN_KEY = 'davra.letters.seen';

/** What the owner has already seen of each letter: the opened word positions, or `open`. */
type Seen = Record<string, number[] | 'open'>;

function readSeen(): Seen | null {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY);
    return raw ? (JSON.parse(raw) as Seen) : null;
  } catch {
    return null;
  }
}

/**
 * Finds what opened since the last visit, so the reveal can be celebrated once: the word
 * positions that just opened in a locked letter, and letters that just opened completely.
 * The very first visit celebrates nothing (there is no "before").
 */
function useFreshReveals(letters: InboxLetter[] | undefined) {
  // What was seen when this screen opened: fixed for the visit, so a refetch keeps the reveal.
  const [before] = useState(readSeen);
  const fresh = useMemo(() => {
    const words: Record<string, number[]> = {};
    const opened: string[] = [];
    for (const l of letters ?? []) {
      const prev = before?.[l.id];
      if (prev === undefined || prev === 'open') continue;
      if (l.state === 'open') {
        opened.push(l.id);
        continue;
      }
      const added = (l.words ?? []).flatMap((w, i) => (w === null || prev.includes(i) ? [] : [i]));
      if (added.length > 0) words[l.id] = added;
    }
    return { words, opened };
  }, [letters, before]);
  useEffect(() => {
    // Wait for the inbox: an empty list before it loads must not wipe what was seen.
    if (!letters) return;
    const now: Seen = {};
    for (const l of letters) {
      now[l.id] =
        l.state === 'open' ? 'open' : (l.words ?? []).flatMap((w, i) => (w === null ? [] : [i]));
    }
    try {
      window.localStorage.setItem(SEEN_KEY, JSON.stringify(now));
    } catch {
      // Private mode: the celebration simply does not persist.
    }
  }, [letters]);
  return fresh;
}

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
      {waiting > 0 && <p className="ld-waiting">{t('waiting', { count: waiting })}</p>}
    </section>
  );
}

/** A locked letter: revealed words in clear, the rest as sealed tiles. */
function LockedWords({ letter, fresh }: { letter: InboxLetter; fresh: number[] }) {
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
            <span key={i} className={fresh.includes(i) ? 'revealed fresh' : 'revealed'}>
              {w}
            </span>
          ),
        )}
      </p>
      {fresh.length > 0 && (
        <p className="new-word" role="status" data-testid="letter-new-word">
          <Sparkles size={14} aria-hidden="true" /> {t('newWord', { count: fresh.length })}
        </p>
      )}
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
  const boxQuery = useQuery<LetterBox>(BOX_KEY, () => lettersApi.mine(), { enabled });
  const inboxQuery = useQuery<Inbox>(INBOX_KEY, () => lettersApi.inbox(), { enabled });
  const box = boxQuery.data;
  const inbox = inboxQuery.data;
  const reveals = useFreshReveals(inbox?.letters);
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
    const link = botLink('letter_box', box.publicId, me?.publicId, 'other');
    await navigator.clipboard?.writeText(link).catch(() => undefined);
    void lettersApi.shareEvent({ objectId: box.publicId, event: 'share_click', ref: me?.publicId });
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
  if (status === 'loading') return <PageSkeleton />;
  if (inboxQuery.error) {
    // The query layer retries on its own every few seconds; this is only the honest in-between.
    return (
      <section className="card stack" data-testid="letters-error">
        <ErrorText error={inboxQuery.error} />
        <p className="hint">{t('retrying')}</p>
      </section>
    );
  }
  if (!ready || !inbox) return <PageSkeleton />;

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
            className={`letter-card ${letter.state === 'open' ? 'open' : 'locked'}${
              reveals.opened.includes(letter.id) ? ' just-opened' : ''
            }`}
            data-testid="letter"
          >
            {letter.state === 'open' ? (
              <>
                {reveals.opened.includes(letter.id) && (
                  <p className="new-word" role="status" data-testid="letter-just-opened">
                    <Sparkles size={14} aria-hidden="true" /> {t('justOpened')}
                  </p>
                )}
                <p data-testid="letter-text">{letter.body}</p>
                <p className="hint">
                  {letter.anonymous
                    ? t('fromAnonymous')
                    : t('fromName', { name: letter.authorName ?? '' })}
                </p>
              </>
            ) : (
              <LockedWords letter={letter} fresh={reveals.words[letter.id] ?? []} />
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
