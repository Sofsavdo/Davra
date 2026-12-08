import { describe, expect, it } from 'vitest';
import { contentHash, editDue, parseChannel, renderPost } from './channel-post-rules';

describe('channel post rules', () => {
  it('accepts public channel names in several forms and refuses the rest', () => {
    expect(parseChannel('@my_channel')).toBe('@my_channel');
    expect(parseChannel('my_channel')).toBe('@my_channel');
    expect(parseChannel('https://t.me/my_channel')).toBe('@my_channel');
    expect(parseChannel('t.me/my_channel/12')).toBe('@my_channel');
    expect(parseChannel('-1001234567890')).toBeNull();
    expect(parseChannel('https://t.me/+AbCdEf')).toBeNull();
    expect(parseChannel('ab')).toBeNull();
  });

  it('renders the top three as plain text in the quiz language', () => {
    const text = renderPost('en', {
      authorName: 'Ali',
      friends: 5,
      questionCount: 10,
      top: [
        { name: 'A', score: 9 },
        { name: 'B', score: 8 },
        { name: 'C', score: 7 },
        { name: 'D', score: 6 },
      ],
    });
    expect(text).toContain('Ali');
    expect(text).toContain('1. A — 9/10');
    expect(text).toContain('3. C — 7/10');
    expect(text).not.toContain('4.');
  });

  it('edits only when the text changed and 30 seconds passed', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    const h1 = contentHash('a');
    const h2 = contentHash('b');
    expect(editDue(h1, h1, null, now)).toBe(false);
    expect(editDue(h2, h1, null, now)).toBe(true);
    expect(editDue(h2, h1, new Date(now.getTime() - 10_000), now)).toBe(false);
    expect(editDue(h2, h1, new Date(now.getTime() - 31_000), now)).toBe(true);
  });
});
