import { DEFAULT_LOCALE, LOCALES } from '@davra/shared';
import { defineRouting } from 'next-intl/routing';

export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'as-needed',
  // Uzbek is the default for everyone; Russian phones are common in Uzbekistan, so the browser or
  // Telegram language is never trusted. People switch language with the visible switcher.
  localeDetection: false,
});
