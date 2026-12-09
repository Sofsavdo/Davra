'use client';

import { encodeStartParam, type ShareSource, TIERS } from '@davra/shared';
import { Camera, Mail, Medal, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { meApi } from '@/lib/api';
import { bizApi, quizTelegramLink, quizWebLink, type TierProgress } from '@/lib/biz';
import { lettersApi } from '@/lib/letters';
import { currentTelegramWebApp } from '@/lib/telegram';
import { useSession } from './session-provider';

const GUIDE_MS = 3000;
const MAX_DOTS = 10;
const INSTAGRAM_STORY_URL = 'https://www.instagram.com/create/story/';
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
    webApp.shareToStory(storyUrl(), {
      text: link,
      ...(webApp.initDataUnsafe.user?.is_premium ? { widget_link: { url: link } } : {}),
    });
  }

  /** Instagram Story (TZ 2.2): copy the link, hand over the 1080x1920 picture, then open Instagram. */
  async function shareStory() {
    const webApp = currentTelegramWebApp();
    event('story_click', 'instagram');
    await copy(quizWebLink(window.location.origin, publicId, ref, 'instagram', locale));
    setNotice(t('storyGuide'));
    try {
      if (isMiniApp && webApp) {
        // Telegram's WebView has no share sheet: save the picture, then open Instagram's Story editor.
        webApp.downloadFile?.({ url: storyUrl(), file_name: `davra-${publicId}.png` });
        await new Promise((r) => setTimeout(r, GUIDE_MS));
        webApp.openLink(INSTAGRAM_STORY_URL);
        return;
      }
      const blob = await (await fetch(storyUrl())).blob();
      const file = new File([blob], `davra-${publicId}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await new Promise((r) => setTimeout(r, GUIDE_MS));
        await navigator.share({ files: [file] });
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      // The user cancelled the share sheet or the browser blocked it; the link is copied anyway.
    }
  }

  async function shareElsewhere() {
    const webApp = currentTelegramWebApp();
    if (isMiniApp && webApp) {
      const link = quizTelegramLink(publicId, ref, 'telegram');
      event('share_click', 'telegram');
      webApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}`);
      return;
    }
    const link = quizWebLink(window.location.origin, publicId, ref, 'other', locale);
    event('share_click', 'other');
    if (navigator.share) {
      try {
        await navigator.share({ url: link });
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
      void lettersApi.shareEvent({ objectId: box.publicId, event: 'share', ref });
      if (isMiniApp && webApp) {
        const bot = process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? 'davra_bot';
        const payload = encodeStartParam({
          kind: 'letter_box',
          objectId: box.publicId,
          refUserId: ref,
          src: 'telegram',
        });
        webApp.openTelegramLink(
          `https://t.me/share/url?url=${encodeURIComponent(`https://t.me/${bot}?start=${payload}`)}`,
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
