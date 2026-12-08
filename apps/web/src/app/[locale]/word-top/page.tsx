import { setRequestLocale } from 'next-intl/server';
import { WordTopView } from '@/components/word-top-view';

export default async function WordTopPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <WordTopView />
    </main>
  );
}
