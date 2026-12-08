import { setRequestLocale } from 'next-intl/server';
import { AdminApp } from '@/components/admin/admin-app';

export const metadata = { robots: { index: false, follow: false } };

/** Sponsor cabinet (TZ 5.3, 8.3): the same staff login and 2FA, scoped to one sponsor. */
export default async function SponsorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <main className="page admin-page">
      <AdminApp mode="sponsor" />
    </main>
  );
}
