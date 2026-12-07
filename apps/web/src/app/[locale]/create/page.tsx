import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { CreateFlow } from '@/components/create-flow';

export default function CreatePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <main className="page">
      <CreateFlow />
    </main>
  );
}
