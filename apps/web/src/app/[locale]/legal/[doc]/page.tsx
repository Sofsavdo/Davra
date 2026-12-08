import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

const DOCS = ['terms', 'privacy', 'rules'] as const;

export function generateStaticParams() {
  return DOCS.map((doc) => ({ doc }));
}

/**
 * Legal documents (TZ 10.2). The texts are drafts that describe what the platform really does; the
 * lawyer replaces them through the translations editor (admin → Sozlamalar) without a deploy.
 */
export default async function LegalPage({
  params,
}: {
  params: Promise<{ locale: string; doc: string }>;
}) {
  const { locale, doc } = await params;
  if (!(DOCS as readonly string[]).includes(doc)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'legal' });
  const points = t.raw(`${doc}.points`) as string[];
  return (
    <main className="page" data-testid="legal">
      <article className="stack">
        <h1>{t(`${doc}.title`)}</h1>
        <p className="hint">{t('draft')}</p>
        <ul>
          {points.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
        <Link href="/">{t('home')}</Link>
      </article>
    </main>
  );
}
