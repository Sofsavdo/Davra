'use client';

import { useEffect, useState } from 'react';

/**
 * True once every image is loaded and decoded (or failed), or after `maxWaitMs`, so a grid of
 * pictures appears in one frame instead of filling in one picture at a time. `null` waits.
 */
export function useImagesReady(urls: string[] | null, maxWaitMs = 1500): boolean {
  const key = urls?.join('|') ?? '';
  const [readyKey, setReadyKey] = useState<string | null>(null);
  useEffect(() => {
    if (!urls) return;
    let alive = true;
    const done = () => alive && setReadyKey(key);
    const timer = window.setTimeout(done, maxWaitMs);
    void Promise.all(
      urls.map((src) => {
        const img = new Image();
        img.src = src;
        return img.decode().catch(() => undefined);
      }),
    ).then(done);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // the joined key names the list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, maxWaitMs]);
  return urls !== null && readyKey === key;
}
