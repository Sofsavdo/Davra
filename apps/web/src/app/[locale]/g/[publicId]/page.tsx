import { setRequestLocale } from 'next-intl/server';
import { GroupChallengeView } from '@/components/group-challenge-view';

export default async function GroupChallengePage({
  params,
}: {
  params: Promise<{ locale: string; publicId: string }>;
}) {
  const { locale, publicId } = await params;
  setRequestLocale(locale);
  return (
    <main className="page">
      <GroupChallengeView publicId={publicId} />
    </main>
  );
}
