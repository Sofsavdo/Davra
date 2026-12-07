import { describe, expect, it } from 'vitest';
import { nextStatus } from './campaign-state';

describe('campaign state machine', () => {
  it('follows the happy path', () => {
    expect(nextStatus('draft', 'submit')).toBe('submitted');
    expect(nextStatus('submitted', 'approve')).toBe('approved');
    expect(nextStatus('approved', 'start')).toBe('active');
    expect(nextStatus('active', 'pause')).toBe('paused');
    expect(nextStatus('paused', 'resume')).toBe('active');
    expect(nextStatus('active', 'finish')).toBe('finished');
  });

  it('lets a returned campaign be resubmitted', () => {
    expect(nextStatus('submitted', 'return')).toBe('returned');
    expect(nextStatus('returned', 'submit')).toBe('submitted');
  });

  it('refuses illegal moves', () => {
    expect(nextStatus('draft', 'approve')).toBeNull();
    expect(nextStatus('rejected', 'submit')).toBeNull();
    expect(nextStatus('finished', 'resume')).toBeNull();
    expect(nextStatus('submitted', 'start')).toBeNull();
  });
});
