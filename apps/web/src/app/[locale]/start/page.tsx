import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { StartForm } from '@/components/start-form';

export default function StartPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <main className="page">
      <StartForm />
    </main>
  );
}
