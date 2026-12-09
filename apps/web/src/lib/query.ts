'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError } from './api';
import { readStorage, writeStorage } from './storage';

/**
 * A tiny stale-while-revalidate cache shared by every widget on a screen.
 *
 * Why: screens used to fetch per widget and pop their parts in one after another. Now a screen
 * waits for all of its keys at once (`useScreenReady`), and the widgets read the same keys
 * synchronously. Results are kept in localStorage per user, so a returning person sees the whole
 * screen instantly and fresh data replaces it in place.
 */

type Entry = { data: unknown; at: number; error?: boolean; cause?: unknown };

const ROOT = 'davra.q.';
/** Keys of this build only: what an older version stored may hold parts that no longer exist. */
const PREFIX = `${ROOT}${process.env.NEXT_PUBLIC_BUILD_ID ?? 'dev'}.`;
/**
 * Stored data is shown at once only while it is this fresh. Older data would be visibly replaced
 * a moment later (the "old screen, then the new one" jump), so the screen waits for the server
 * instead and appears once, complete (with `useScreenReady`'s time limit as the fallback).
 */
const SHOW_STORED_MS = 30 * 60_000;
const memory = new Map<string, Entry>();
const inflight = new Map<string, Promise<unknown>>();
const listeners = new Set<() => void>();
let scope = 'anon';

// Drop what older builds left behind (once per page load).
if (typeof window !== 'undefined') {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(ROOT) && !k.startsWith(PREFIX)) localStorage.removeItem(k);
    }
  } catch {
    // storage unavailable
  }
}

function emit() {
  for (const l of listeners) l();
}

function storageKey(key: string) {
  return `${PREFIX}${scope}.${key}`;
}

/** Per-person cache: called by the session once it knows who is signed in. */
export function setQueryScope(next: string) {
  if (next === scope) return;
  scope = next;
  memory.clear();
  emit();
}

/** Forget everything (sign-out, account switch). */
export function clearQueryCache() {
  memory.clear();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(ROOT)) localStorage.removeItem(k);
    }
  } catch {
    // storage unavailable
  }
  emit();
}

export function peek<T>(key: string): T | undefined {
  const hit = memory.get(key);
  if (hit) return hit.error ? undefined : (hit.data as T);
  if (typeof window === 'undefined') return undefined;
  const raw = readStorage(storageKey(key));
  if (!raw) return undefined;
  try {
    const entry = JSON.parse(raw) as Entry;
    if (Date.now() - entry.at > SHOW_STORED_MS) return undefined;
    memory.set(key, entry);
    return entry.data as T;
  } catch {
    return undefined;
  }
}

function has(key: string) {
  return memory.has(key) || peek(key) !== undefined;
}

const RETRY_DELAYS_MS = [700, 1800];

/** A flaky network or a server mid-deploy (5xx) gets two quiet retries; a real 4xx answer does not. */
async function withRetry<T>(fetcher: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetcher();
    } catch (e) {
      const transient = !(e instanceof ApiError) || e.status >= 500;
      const wait = RETRY_DELAYS_MS[attempt];
      if (!transient || wait === undefined) throw e;
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}

/** Fetches once per key at a time; the result lands in memory, localStorage and every subscriber. */
export function fetchQuery<T>(key: string, fetcher: () => Promise<T>, persist = true): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const promise = withRetry(fetcher).then(
    (data) => {
      const prev = memory.get(key);
      const same = prev && !prev.error && JSON.stringify(prev.data) === JSON.stringify(data);
      const entry = { data, at: Date.now() };
      memory.set(key, entry);
      if (persist) writeStorage(storageKey(key), JSON.stringify(entry));
      if (!same) emit();
      return data;
    },
    (error: unknown) => {
      if (!memory.has(key)) {
        memory.set(key, { data: null, at: Date.now(), error: true, cause: error });
        emit();
      }
      throw error;
    },
  );
  inflight.set(key, promise);
  void promise.finally(() => inflight.delete(key)).catch(() => undefined);
  return promise;
}

/** Put a fresh server answer straight into the cache (e.g. one a POST returned). */
export function setQueryData<T>(key: string, data: T, persist = true) {
  const entry = { data, at: Date.now() };
  memory.set(key, entry);
  if (persist) writeStorage(storageKey(key), JSON.stringify(entry));
  emit();
}

/** Drop a key so the next screen that needs it fetches it fresh (after a game, a new test, ...). */
export function invalidate(...keys: string[]) {
  for (const k of keys) {
    memory.delete(k);
    writeStorage(storageKey(k), null);
  }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export interface QueryResult<T> {
  /** undefined while nothing is known yet; null after an error with nothing cached. */
  data: T | null | undefined;
  settled: boolean;
  /** The failure behind `data === null`, for ErrorText. */
  error?: unknown;
}

/**
 * Cached data at once (if any), revalidated in the background. `enabled: false` waits (e.g. for
 * the session) without fetching.
 */
export function useQuery<T>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: { enabled?: boolean; persist?: boolean } = {},
): QueryResult<T> {
  const enabled = options.enabled ?? true;
  const entry = useSyncExternalStore(
    subscribe,
    () =>
      key
        ? (memory.get(key) ?? (peek(key) !== undefined ? memory.get(key) : undefined))
        : undefined,
    () => undefined,
  );
  useEffect(() => {
    if (!key || !enabled) return;
    void fetchQuery(key, fetcher, options.persist ?? true).catch(() => undefined);
    // the fetcher is a fresh closure every render; the key names what it loads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  const failed = Boolean(entry?.error);
  useEffect(() => {
    // A failure is not forever: drop it and ask again every few seconds while the screen is open.
    if (!key || !enabled || !failed) return;
    const id = window.setTimeout(() => {
      if (memory.get(key)?.error) memory.delete(key);
      void fetchQuery(key, fetcher, options.persist ?? true).catch(() => undefined);
    }, 6000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, failed, entry]);
  if (!entry) return { data: undefined, settled: false };
  if (entry.error) return { data: null, settled: true, error: entry.cause };
  return { data: entry.data as T, settled: true };
}

/**
 * True once every key has something to show (cache or a finished request), or after `maxWaitMs`
 * so a slow widget never holds the screen. The screen then renders in one frame.
 */
export function useScreenReady(keys: (string | null)[], maxWaitMs = 1800): boolean {
  const live = keys.filter((k): k is string => Boolean(k));
  const allKnown = useSyncExternalStore(
    subscribe,
    () => live.every((k) => has(k)),
    () => false,
  );
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (allKnown) return;
    const id = window.setTimeout(() => setTimedOut(true), maxWaitMs);
    return () => window.clearTimeout(id);
  }, [allKnown, maxWaitMs]);
  return allKnown || timedOut;
}
