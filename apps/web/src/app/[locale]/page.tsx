import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { HomeView } from '@/components/home-view';

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return <HomeView />;
}
