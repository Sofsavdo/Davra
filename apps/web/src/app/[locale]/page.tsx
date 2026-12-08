import { setRequestLocale } from 'next-intl/server';
import { use } from 'react';
import { preload } from 'react-dom';
import { HomeView } from '@/components/home-view';

/** Art the home screen shows first: fetched with the HTML, so it is decoded before the screen appears. */
const HOME_ART = ['/art/daily.webp', '/art/blitz.webp', '/art/wordTop.webp', '/art/memory.webp'];

export default function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = use(params);
  setRequestLocale(locale);
  preload('/art/hero-summit.webp', {
    as: 'image',
    imageSrcSet: '/art/hero-summit-sm.webp 768w, /art/hero-summit.webp 1280w',
    imageSizes: '(min-width: 1024px) 860px, 100vw',
    fetchPriority: 'high',
  });
  for (const href of HOME_ART) preload(href, { as: 'image' });
  return <HomeView />;
}
