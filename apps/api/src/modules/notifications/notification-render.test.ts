import { describe, expect, it } from 'vitest';
import { renderNotification } from './notification-render';

const https = {
  botUsername: 'b',
  miniAppName: 'app',
  webBaseUrl: 'https://davra.example',
  mainApp: false,
};
const local = { ...https, webBaseUrl: 'http://localhost:3000' };

describe('renderNotification pictures', () => {
  it('adds the banner to celebration messages on https only', () => {
    const won = renderNotification('prize_won', { prizeName: 'X', claimDays: 3 }, 'uz', https);
    expect(won?.photo).toBe('https://davra.example/bot/banner.jpg');
    expect(renderNotification('prize_won', {}, 'uz', local)?.photo).toBeUndefined();
  });

  it('announces a secret letter without text, with the envelope picture and the letters button', () => {
    const m = renderNotification('letter_received', {}, 'uz', https);
    expect(m?.text).toContain('sirli maktub');
    expect(m?.photo).toBe('https://davra.example/bot/letter.jpg');
    expect(m?.button?.url).toBe('https://davra.example/letters');
    expect(renderNotification('letter_word', {}, 'uz', https)?.photo).toBe(
      'https://davra.example/bot/letter.jpg',
    );
  });

  it('keeps routine messages as plain text', () => {
    expect(renderNotification('quiz_digest', { count: 2 }, 'uz', https)?.photo).toBeUndefined();
  });
});
