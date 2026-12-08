import { setRequestLocale } from 'next-intl/server';
import { AdminApp } from '@/components/admin/admin-app';

export const metadata = { robots: { index: false, follow: false } };

export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page admin-page theme-dark">
      <AdminApp />
    </main>
  );
}
