import { notFound } from 'next/navigation';

/** Any unknown path under a locale renders the translated 404 state. */
export default function CatchAll() {
  notFound();
}
