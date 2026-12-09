// Thin typed access to the official Telegram Web Apps script (open question Q29: no npm SDK).

export interface StoryShareParams {
  text?: string;
  widget_link?: { url: string; name?: string };
}

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { start_param?: string; user?: { is_premium?: boolean } };
  colorScheme: 'light' | 'dark';
  ready(): void;
  expand(): void;
  openTelegramLink(url: string): void;
  openLink(url: string): void;
  /** Bot API 8.0+: saves a file to the device; missing on old clients. */
  downloadFile?(params: { url: string; file_name: string }): void;
  /** Events such as `shareMessageFailed` (payload `{ error }`). */
  onEvent?(event: string, handler: (payload?: { error?: string }) => void): void;
  offEvent?(event: string, handler: (payload?: { error?: string }) => void): void;
  /** Bot API 8.0+: sends a prepared inline message (picture + caption + button) to a chat the user picks. */
  shareMessage?(messageId: string, callback?: (sent: boolean) => void): void;
  /** Bot API 7.8+; missing on old clients. */
  shareToStory?(mediaUrl: string, params?: StoryShareParams): void;
  /** Bot API 6.1+: header and background colours of the Mini App frame. */
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  /** Bot API 7.10+ */
  setBottomBarColor?(color: string): void;
  /** Bot API 6.9+: asks the user to let the bot write to them. */
  requestWriteAccess?(callback?: (granted: boolean) => void): void;
  /** Bot API 6.1+: the back arrow in Telegram's own header. */
  BackButton?: {
    show(): void;
    hide(): void;
    onClick(cb: () => void): void;
    offClick(cb: () => void): void;
  };
  /** Bot API 6.1+: native taptic feedback. */
  HapticFeedback?: {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  /** Bot API 7.7+: stop a swipe-down from closing the Mini App mid-round. */
  disableVerticalSwipes?(): void;
  enableVerticalSwipes?(): void;
}

declare global {
  interface Window {
    Telegram?: { WebApp?: TelegramWebApp };
  }
}

const SCRIPT_URL = 'https://telegram.org/js/telegram-web-app.js';
const MINI_APP_FLAG = 'davra.miniApp';

/** Telegram passes launch data in the URL hash; remember it for in-app navigation. */
export function isTelegramMiniApp(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hash.includes('tgWebAppData')) {
    sessionStorage.setItem(MINI_APP_FLAG, '1');
    return true;
  }
  return sessionStorage.getItem(MINI_APP_FLAG) === '1';
}

let loading: Promise<TelegramWebApp | null> | null = null;

/** Loads telegram-web-app.js only inside Telegram, so the guest web page stays small. */
export function loadTelegramWebApp(): Promise<TelegramWebApp | null> {
  if (!isTelegramMiniApp()) return Promise.resolve(null);
  if (window.Telegram?.WebApp) return Promise.resolve(window.Telegram.WebApp);
  loading ??= new Promise((resolve) => {
    // the layout's boot script may already be fetching it
    const existing = document.getElementById('tg-sdk') as HTMLScriptElement | null;
    const script = existing ?? document.createElement('script');
    if (!existing) {
      script.src = SCRIPT_URL;
      script.async = true;
    }
    // a load/error that fired before we listened must not hang the session
    window.setTimeout(() => resolve(window.Telegram?.WebApp ?? null), 6000);
    script.addEventListener('load', () => {
      const webApp = window.Telegram?.WebApp ?? null;
      webApp?.ready();
      webApp?.expand();
      // Paint Telegram's own frame in the app's night colour so the header does not flash grey.
      try {
        webApp?.setHeaderColor?.('#0d0b1f');
        webApp?.setBackgroundColor?.('#0d0b1f');
        webApp?.setBottomBarColor?.('#0d0b1f');
      } catch {
        // old clients: keep Telegram's colours
      }
      resolve(webApp);
    });
    script.addEventListener('error', () => resolve(null));
    if (!existing) document.head.appendChild(script);
  });
  return loading;
}

/** The already-loaded WebApp object, if any (call after loadTelegramWebApp). */
export function currentTelegramWebApp(): TelegramWebApp | null {
  return typeof window === 'undefined' ? null : (window.Telegram?.WebApp ?? null);
}

export type HapticKind = 'tap' | 'select' | 'success' | 'error' | 'warning';

/** Native haptics inside Telegram; a no-op on the web and on old clients. */
export function haptic(kind: HapticKind): void {
  const feedback = currentTelegramWebApp()?.HapticFeedback;
  if (!feedback) return;
  try {
    if (kind === 'tap') feedback.impactOccurred('light');
    else if (kind === 'select') feedback.selectionChanged();
    else feedback.notificationOccurred(kind);
  } catch {
    // old clients without haptics
  }
}

/** While a round runs, a swipe down must not close the Mini App (Bot API 7.7+). */
export function setRoundSwipeLock(locked: boolean): void {
  const webApp = currentTelegramWebApp();
  try {
    if (locked) webApp?.disableVerticalSwipes?.();
    else webApp?.enableVerticalSwipes?.();
  } catch {
    // old clients: swipes stay as they are
  }
}
