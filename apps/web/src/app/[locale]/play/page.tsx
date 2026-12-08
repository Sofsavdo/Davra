import { setRequestLocale } from 'next-intl/server';
import { PlayHub } from '@/components/play-hub';

export default async function PlayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <PlayHub />;
}
