import { setRequestLocale } from 'next-intl/server';
import { ExternalGamesList } from '@/components/external-games-list';

export default async function GamesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <ExternalGamesList />
    </main>
  );
}
