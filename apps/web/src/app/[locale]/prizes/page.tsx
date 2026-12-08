import { setRequestLocale } from 'next-intl/server';
import { MyPrizes } from '@/components/my-prizes';

export default async function PrizesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <MyPrizes />
    </main>
  );
}
