import { GrammyError } from 'grammy';

const MAX_WAIT_SEC = 30;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs a Bot API call; on a 429 it waits the `retry_after` Telegram asked for (capped) and tries
 * once more (CLAUDE.md: always honour `retry_after`). Any other error is thrown as it is.
 */
export async function withRetryAfter<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!(error instanceof GrammyError) || error.error_code !== 429) throw error;
    const wait = Math.min(error.parameters.retry_after ?? 1, MAX_WAIT_SEC);
    await sleep(wait * 1000);
    return call();
  }
}

/** The bot can no longer write to this chat (removed, chat gone, or rights taken away). */
export function chatGone(error: unknown): boolean {
  if (!(error instanceof GrammyError)) return false;
  if (error.error_code === 403) return true;
  return (
    error.error_code === 400 &&
    /chat not found|have no rights|not enough rights|upgraded to a supergroup/i.test(
      error.description,
    )
  );
}
