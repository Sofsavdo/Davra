// The person's language choice, kept where every layer can see it at once (TZ 3.1, design spec 3).
//
// Switching language swaps the whole [locale] layout, so the session restarts from the stored
// profile. Without this the restarted page saw the old profile language and sent the person back
// (the switch "worked on the second try" and flickered). The cookie also lets the server open the
// right language on the next visit, instead of drawing Uzbek first and redirecting in the browser.

/** Read by `src/proxy.ts`; plain constant so the server bundle can import it. */
export const LANG_COOKIE = 'davra_lang';
const PICKED_KEY = 'davra.langPicked';
const ME_KEY = 'davra.me';

function setCookie(locale: string) {
  document.cookie = `${LANG_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

/** An explicit pick in the switcher: wins over the saved profile for the rest of this visit. */
export function rememberPickedLang(locale: string) {
  try {
    setCookie(locale);
    sessionStorage.setItem(PICKED_KEY, locale);
    const raw = localStorage.getItem(ME_KEY);
    if (raw) localStorage.setItem(ME_KEY, JSON.stringify({ ...JSON.parse(raw), lang: locale }));
  } catch {
    // storage or cookies unavailable: the profile update still carries the choice
  }
}

/** True when the person picked a language during this visit. */
export function pickedLangThisVisit(): boolean {
  try {
    return sessionStorage.getItem(PICKED_KEY) !== null;
  } catch {
    return false;
  }
}

/** The profile language confirmed by the server: remembered for the server's next redirect. */
export function rememberProfileLang(locale: string) {
  try {
    setCookie(locale);
  } catch {
    // cookies unavailable
  }
}
