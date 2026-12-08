import { describe, expect, it, vi } from 'vitest';
import { cachedPng } from './og';

const png = (byte: number) => () => new Response(new Uint8Array([byte]));

describe('cachedPng', () => {
  it('draws a card once and serves the same bytes again', async () => {
    const render = vi.fn(png(7));
    const first = await cachedPng('t:story:a', render);
    const second = await cachedPng('t:story:a', render);
    expect(render).toHaveBeenCalledTimes(1);
    expect(first.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await second.arrayBuffer())).toEqual(new Uint8Array([7]));
  });

  it('draws again when anything shown on the card changes', async () => {
    const render = vi.fn(png(1));
    await cachedPng('t:story:{"name":"A"}', render);
    await cachedPng('t:story:{"name":"B"}', render);
    expect(render).toHaveBeenCalledTimes(2);
  });
});
