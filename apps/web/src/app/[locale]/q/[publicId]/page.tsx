import { type Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AnswerFlow } from '@/components/answer-flow';
import { ServerRefresh } from '@/components/server-refresh';
import { fetchPublicQuiz, loadPublicQuiz, webBaseUrl } from '@/lib/server-api';

type Params = Promise<{ locale: string; publicId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, publicId } = await params;
  const quiz = await fetchPublicQuiz(publicId);
  const t = await getTranslations({ locale: quiz?.lang ?? locale, namespace: 'card' });
  if (!quiz) return {};
  const title = t('title', { name: quiz.authorName });
  const image = new URL(`/card/quiz/${quiz.publicId}/preview`, webBaseUrl()).toString();
  return {
    title,
    description: t('subtitle', { count: quiz.questionCount }),
    openGraph: { title, images: [{ url: image, width: 1200, height: 630 }] },
    twitter: { card: 'summary_large_image', images: [image] },
  };
}

export default async function QuizPage({ params }: { params: Params }) {
  const { locale, publicId } = await params;
  setRequestLocale(locale);
  const { value: quiz, unavailable } = await loadPublicQuiz(publicId);
  const t = await getTranslations('quiz');
  return (
    <main className="page">
      {quiz ? (
        <AnswerFlow initial={quiz} />
      ) : unavailable ? (
        <ServerRefresh />
      ) : (
        <p className="card">{t('notFound')}</p>
      )}
    </main>
  );
}
