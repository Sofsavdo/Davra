'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { type PublicCard } from '@/lib/cards';

/** What a friend sees when they open a card link: the card itself and a way to make their own. */
export function CardPublicView({ card }: { card: PublicCard }) {
  const t = useTranslations('cardMaker');
  return (
    <section className="card stack" data-testid="card-public">
      {/* The picture is drawn by the server (Satori); a plain <img> is enough for a share preview. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/card/card/${card.publicId}/preview`}
        alt={
          card.kind === 'greeting'
            ? (card.name ?? '')
            : card.kind === 'recap'
              ? t('recapAlt')
              : t(`games.${card.game ?? 'blitz'}`)
        }
        width={1200}
        height={630}
        style={{ width: '100%', height: 'auto' }}
      />
      <p className="hint">{t('from', { name: card.authorName })}</p>
      <Link className="button primary" href="/cards" data-testid="card-make-own">
        {t('makeOwn')}
      </Link>
    </section>
  );
}
