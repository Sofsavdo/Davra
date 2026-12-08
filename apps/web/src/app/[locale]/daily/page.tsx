import { setRequestLocale } from 'next-intl/server';
import { DailyView } from '@/components/daily-view';

export default async function DailyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <DailyView />
    </main>
  );
}
