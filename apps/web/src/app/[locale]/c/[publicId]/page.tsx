import { type Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CardPublicView } from '@/components/card-public-view';
import { ServerRefresh } from '@/components/server-refresh';
import { fetchPublicCard, loadPublicCard, webBaseUrl } from '@/lib/server-api';

type Params = Promise<{ locale: string; publicId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, publicId } = await params;
  const card = await fetchPublicCard(publicId);
  if (!card) return {};
  const t = await getTranslations({ locale: card.lang ?? locale, namespace: 'cardMaker' });
  const title =
    card.kind === 'greeting'
      ? t('greetingTitle', { name: card.name ?? '' })
      : t('resultTitle', { name: card.authorName, score: card.score ?? 0 });
  const image = new URL(`/card/card/${card.publicId}/preview`, webBaseUrl()).toString();
  return {
    title,
    openGraph: { title, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}

export default async function CardPage({ params }: { params: Params }) {
  const { locale, publicId } = await params;
  setRequestLocale(locale);
  const { value: card, unavailable } = await loadPublicCard(publicId);
  const t = await getTranslations('cardMaker');
  return (
    <main className="page">
      {card ? (
        <CardPublicView card={card} />
      ) : unavailable ? (
        <ServerRefresh />
      ) : (
        <p className="card">{t('notFound')}</p>
      )}
    </main>
  );
}
