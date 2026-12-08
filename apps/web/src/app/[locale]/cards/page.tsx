import { setRequestLocale } from 'next-intl/server';
import { Suspense } from 'react';
import { CardMaker } from '@/components/card-maker';

export default async function CardsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <Suspense>
        <CardMaker />
      </Suspense>
    </main>
  );
}
