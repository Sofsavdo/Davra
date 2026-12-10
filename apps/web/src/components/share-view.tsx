'use client';

import { type ShareSource, TIERS } from '@davra/shared';
import { Camera, Mail, Medal, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { api, meApi } from '@/lib/api';
import { bizApi, quizTelegramLink, type TierProgress } from '@/lib/biz';
import { lettersApi } from '@/lib/letters';
import { botLink, botMention, shortWebLink, telegramShareUrl } from '@/lib/share-link';
import { currentTelegramWebApp } from '@/lib/telegram';
import { useSession } from './session-provider';

const GUIDE_MS = 3000;
const MAX_DOTS = 10;
// Opens Instagram's Story camera on phones; the web address is the fallback where the app is missing.
const INSTAGRAM_STORY_APP = 'instagram://story-camera';
const INSTAGRAM_WEB = 'https://www.instagram.com/';
const WRITE_ACCESS_FLAG = 'davra.writeAccessAsked';

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * First screen after creating (TZ 2.2): the tier goal with 1-2-3 dots, Instagram Story first,
 * "send somewhere else" second. The Mini App adds a separate Telegram Story button (shareToStory).
 */
export function ShareView({ publicId, progress }: { publicId: string; progress: TierProgress }) {
  const t = useTranslations('share');
  const locale = useLocale();
  const tiers = useTranslations('tiers');
  const { me, isMiniApp } = useSession();
  const [notice, setNotice] = useState<string | null>(null);
  const ref = me?.publicId;

  // Mini App: ask once per session for permission to message the author (TZ 4.1 "automatically").
  useEffect(() => {
    if (!isMiniApp || sessionStorage.getItem(WRITE_ACCESS_FLAG)) return;
    sessionStorage.setItem(WRITE_ACCESS_FLAG, '1');
    currentTelegramWebApp()?.requestWriteAccess?.((granted) => {
      if (granted) void meApi.writeAccess().catch(() => undefined);
    });
  }, [isMiniApp]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), GUIDE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  // The picture is fetched ahead: share sheets need the tap that opens them, so no waiting after it.
  const [card, setCard] = useState<File | null>(null);
  useEffect(() => {
    let alive = true;
    fetch(new URL(`/card/quiz/${publicId}/story`, window.location.origin).toString())
      .then((r) => r.blob())
      .then((blob) => {
        if (alive) setCard(new File([blob], `davra-${publicId}.png`, { type: 'image/png' }));
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [publicId]);

  const goal = TIERS.find((x) => x.tier === progress.nextTier);
  const done = goal ? progress.friendsAnswered : 0;
  const storyUrl = () => new URL(`/card/quiz/${publicId}/story`, window.location.origin).toString();
  const event = (name: string, src: ShareSource) =>
    void bizApi.shareEvent({ objectId: publicId, event: name, ref, src });

  /** Telegram's own Story (Mini App only). */
  function shareTelegramStory() {
    const webApp = currentTelegramWebApp();
    if (!webApp?.shareToStory) return;
    const link = quizTelegramLink(publicId, ref, 'telegram_story');
    event('story_click', 'telegram_story');
    // Story captions are short (200 characters without Premium): the invitation, then the bot link.
    webApp.shareToStory(storyUrl(), {
      // A link in a story caption is not tappable (only Premium widgets are), a mention always is.
      text: `${t('inviteText')} ${botMention()}`.slice(0, 200),
      ...(webApp.initDataUnsafe.user?.is_premium ? { widget_link: { url: link } } : {}),
    });
  }

  /** Instagram Story (TZ 2.2): copy the link, hand over the 1080x1920 picture, then open Instagram. */
  async function shareStory() {
    const webApp = currentTelegramWebApp();
    event('story_click', 'instagram');
    const link = shortWebLink('quiz', publicId, ref, 'instagram', locale);
    // The share sheet must open inside the tap, so it goes first; copying runs alongside it.
    const copied = copy(link);
    if (!(isMiniApp && webApp) && card && navigator.canShare?.({ files: [card] })) {
      try {
        await navigator.share({ files: [card], text: `${t('inviteText')}\n${link}` });
      } catch {
        // The user closed the share sheet.
      }
      await copied;
      return;
    }
    await copied;
    setNotice(t('storyGuide'));
    try {
      if (isMiniApp && webApp) {
        // Telegram's WebView has no share sheet: save the picture, then open Instagram's Story camera.
        webApp.downloadFile?.({ url: storyUrl(), file_name: `davra-${publicId}.png` });
        await new Promise((r) => setTimeout(r, GUIDE_MS));
        webApp.openLink(INSTAGRAM_STORY_APP);
        window.setTimeout(() => webApp.openLink(INSTAGRAM_WEB), 1200);
        return;
      }
      const a = document.createElement('a');
      a.href = card ? URL.createObjectURL(card) : storyUrl();
      a.download = `davra-${publicId}.png`;
      a.click();
      if (card) URL.revokeObjectURL(a.href);
    } catch {
      // The browser blocked the download; the link is copied anyway.
    }
  }

  /** The card picture with the invitation and the link under it, to any chat (Mini App) or app. */
  async function shareElsewhere() {
    const webApp = currentTelegramWebApp();
    if (isMiniApp && webApp) {
      const link = quizTelegramLink(publicId, ref, 'telegram');
      event('share_click', 'telegram');
      if (webApp.shareMessage) {
        try {
          const prepared = await api<{ id: string }>('POST', '/share/prepared', {
            quizId: publicId,
            text: t('inviteText'),
            url: link,
            button: t('openTest'),
          });
          // Telegram reports a refused send (bad picture, expired message) as an event, not an error.
          const done = () => {
            webApp.offEvent?.('shareMessageFailed', onFailed);
            webApp.offEvent?.('shareMessageSent', done);
          };
          const onFailed = (payload?: { error?: string }) => {
            done();
            if (payload?.error === 'USER_DECLINED') return;
            setNotice(`${t('pictureFailed')} (${payload?.error ?? '?'})`);
            webApp.openTelegramLink(telegramShareUrl(link, t('inviteText')));
          };
          webApp.onEvent?.('shareMessageFailed', onFailed);
          webApp.onEvent?.('shareMessageSent', done);
          webApp.shareMessage(prepared.id);
          return;
        } catch {
          // Old client or the picture could not be prepared: the text share below still works.
        }
      }
      webApp.openTelegramLink(telegramShareUrl(link, t('inviteText')));
      return;
    }
    const link = quizTelegramLink(publicId, ref, 'other');
    event('share_click', 'other');
    const text = `${t('inviteText')}\n${link}`;
    if (card && navigator.canShare?.({ files: [card] })) {
      try {
        await navigator.share({ files: [card], text });
        return;
      } catch {
        // fall through to copying
      }
    } else if (navigator.share) {
      try {
        await navigator.share({ url: link, text: t('inviteText') });
        return;
      } catch {
        // fall through to copying
      }
    }
    if (await copy(link)) setNotice(t('copied'));
  }

  /** The author's secret-letter link: "write me a letter" next to the test (TZ 4.2). */
  async function shareLetterLink() {
    try {
      const box = await lettersApi.mine();
      const webApp = currentTelegramWebApp();
      void lettersApi.shareEvent({ objectId: box.publicId, event: 'share_click', ref });
      if (isMiniApp && webApp) {
        webApp.openTelegramLink(
          telegramShareUrl(botLink('letter_box', box.publicId, ref, 'telegram'), t('lettersShare')),
        );
        return;
      }
      const url = new URL(`/l/${box.publicId}`, window.location.origin);
      if (ref) url.searchParams.set('ref', ref);
      url.searchParams.set('src', 'other');
      if (navigator.share) {
        try {
          await navigator.share({ url: url.toString() });
          return;
        } catch {
          // fall through to copying
        }
      }
      if (await copy(url.toString())) setNotice(t('copied'));
    } catch {
      // No letter box yet or offline: the test share above still works.
    }
  }

  return (
    <section className="card stack" data-testid="share-view" data-public-id={publicId}>
      <h2>{t('ready')}</h2>
      <p data-testid="share-challenge">{t('challengeLine')}</p>
      {goal ? (
        <>
          <p>{t('tierGoal', { count: goal.friends, tier: tiers(goal.tier) })}</p>
          {goal.friends <= MAX_DOTS ? (
            <ol className="dots" aria-label={t('friends', { count: done })}>
              {Array.from({ length: goal.friends }, (_, i) => (
                <li key={i} className={i < done ? 'on' : ''}>
                  {i + 1}
                </li>
              ))}
            </ol>
          ) : (
            <progress max={goal.friends} value={done} aria-label={t('friends', { count: done })} />
          )}
        </>
      ) : (
        <p>{t('tierTop', { tier: tiers(progress.tier) })}</p>
      )}
      <ol className="tier-row" aria-label={t('tierLadder')}>
        {TIERS.map((x) => (
          <li
            key={x.tier}
            className={`chip ${progress.friendsAnswered >= x.friends ? 'success' : 'muted'}`}
          >
            <Medal size={14} aria-hidden="true" /> {tiers(x.tier)} · {x.friends}
          </li>
        ))}
      </ol>
      <button type="button" className="primary" onClick={shareStory}>
        <Camera size={18} aria-hidden="true" /> {t('story')}
      </button>
      {isMiniApp && (
        <button type="button" className="secondary" onClick={shareTelegramStory}>
          {t('telegramStory')}
        </button>
      )}
      <button type="button" className="secondary" onClick={shareElsewhere}>
        <Share2 size={18} aria-hidden="true" /> {isMiniApp ? t('telegram') : t('other')}
      </button>
      <button
        type="button"
        className="link-button"
        onClick={shareLetterLink}
        data-testid="share-letters"
      >
        <Mail size={16} aria-hidden="true" /> {t('lettersShare')}
      </button>
      <p className="hint">{t('lettersShareHint')}</p>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
    </section>
  );
}
