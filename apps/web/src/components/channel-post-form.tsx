'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { type ChannelPost, channelPostsApi } from '@/lib/channel-posts';
import { AddToChannelButton } from './add-bot';
import { ErrorText } from './error-text';
import { useSession } from './session-provider';

/**
 * "Post to my channel" (TZ 2.1): the author makes the bot an admin of their channel, names it here,
 * and the bot posts the test and keeps the post up to date. Telegram-verified authors only.
 */
export function ChannelPostForm({ publicId }: { publicId: string }) {
  const t = useTranslations('channelPost');
  const { me } = useSession();
  const [channel, setChannel] = useState('');
  const [posts, setPosts] = useState<ChannelPost[]>([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!me?.isTelegramVerified) return;
    let alive = true;
    channelPostsApi.list().then(
      (rows) => alive && setPosts(rows.filter((p) => p.quizPublicId === publicId)),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, [me?.isTelegramVerified, publicId]);

  if (!me?.isTelegramVerified) return <p className="hint">{t('needTelegram')}</p>;

  async function post() {
    setPending(true);
    setError(null);
    try {
      const made = await channelPostsApi.create(channel, publicId);
      setPosts((prev) => [made, ...prev.filter((p) => p.id !== made.id)]);
      setChannel('');
    } catch (e) {
      setError(e);
    } finally {
      setPending(false);
    }
  }

  async function stop(id: string) {
    try {
      const stopped = await channelPostsApi.stop(id);
      setPosts((prev) => prev.map((p) => (p.id === id ? stopped : p)));
    } catch (e) {
      setError(e);
    }
  }

  return (
    <section className="card stack" data-testid="channel-post">
      <h2>{t('title')}</h2>
      <p className="hint">{t('intro')}</p>
      <AddToChannelButton />
      <input
        value={channel}
        onChange={(e) => setChannel(e.target.value)}
        placeholder={t('placeholder')}
        aria-label={t('placeholder')}
        maxLength={80}
        data-testid="channel-input"
      />
      <button
        type="button"
        className="primary"
        disabled={pending || channel.trim().length < 5}
        onClick={post}
        data-testid="channel-post-button"
      >
        {t('post')}
      </button>
      <ErrorText error={error} />
      {posts.length > 0 && (
        <ul className="stack">
          {posts.map((p) => (
            <li key={p.id} data-testid="channel-post-row" data-status={p.status}>
              {p.channelName} — {t(`status.${p.status}`)}
              {p.status === 'active' && (
                <button type="button" className="link" onClick={() => stop(p.id)}>
                  {t('stop')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
