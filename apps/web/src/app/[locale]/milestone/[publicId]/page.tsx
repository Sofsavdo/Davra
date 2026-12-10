import { type Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MilestoneView } from '@/components/milestone-view';
import { ServerRefresh } from '@/components/server-refresh';
import { fetchMilestone, loadMilestone, webBaseUrl } from '@/lib/server-api';

type Params = Promise<{ locale: string; publicId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, publicId } = await params;
  const award = await fetchMilestone(publicId);
  if (!award) return {};
  const t = await getTranslations({ locale: award.lang ?? locale, namespace: 'milestone' });
  const title = t('metaTitle', { name: award.displayName });
  const image = new URL(`/card/milestone/${award.publicId}/preview`, webBaseUrl()).toString();
  return {
    title,
    openGraph: { title, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}

export default async function MilestonePage({ params }: { params: Params }) {
  const { locale, publicId } = await params;
  setRequestLocale(locale);
  const { value: award, unavailable } = await loadMilestone(publicId);
  const t = await getTranslations('milestone');
  return (
    <main className="page">
      {award ? (
        <MilestoneView publicId={award.publicId} />
      ) : unavailable ? (
        <ServerRefresh />
      ) : (
        <p className="card">{t('notFound')}</p>
      )}
    </main>
  );
}
