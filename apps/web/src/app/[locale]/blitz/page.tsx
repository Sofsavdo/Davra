import { setRequestLocale } from 'next-intl/server';
import { BlitzView } from '@/components/blitz-view';

export default async function BlitzPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <BlitzView />
    </main>
  );
}
