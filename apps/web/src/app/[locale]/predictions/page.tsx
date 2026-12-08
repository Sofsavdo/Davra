import { setRequestLocale } from 'next-intl/server';
import { PredictionsView } from '@/components/predictions-view';

export default async function PredictionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <PredictionsView />
    </main>
  );
}
