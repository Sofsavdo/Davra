import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { RecoverForm } from '@/components/recover-form';

export default function RecoverPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <main className="page">
      <RecoverForm />
    </main>
  );
}
