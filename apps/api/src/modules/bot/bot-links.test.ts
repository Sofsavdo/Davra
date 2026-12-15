import { describe, expect, it } from 'vitest';
import { addToChannelLink, addToGroupLink, type BotLinkConfig, miniAppLink } from './bot-links';

const cfg = (mainApp: boolean): BotLinkConfig => ({
  botUsername: 'davra_bot',
  miniAppName: 'app',
  webBaseUrl: 'https://davra.example',
  mainApp,
});
const share = {
  kind: 'quiz',
  objectId: 'Ab3dE5fG7h',
  refUserId: 'Zx9yW8vU7t',
  src: 'group',
} as const;

describe('bot links (TZ 3.2)', () => {
  it('opens the app in one tap when the Main Mini App is on', () => {
    expect(miniAppLink(cfg(true), share)).toBe(
      'https://t.me/davra_bot?startapp=t_Ab3dE5fG7h_Zx9yW8vU7t_g',
    );
    expect(miniAppLink(cfg(true))).toBe('https://t.me/davra_bot?startapp');
  });

  it('falls back to the bot chat when it is off', () => {
    expect(miniAppLink(cfg(false), share)).toBe(
      'https://t.me/davra_bot?start=t_Ab3dE5fG7h_Zx9yW8vU7t_g',
    );
    expect(miniAppLink(cfg(false))).toBe('https://t.me/davra_bot/app');
  });

  it('builds the add-to-group and add-to-channel links', () => {
    expect(addToGroupLink(cfg(false))).toBe('https://t.me/davra_bot?startgroup=challenge');
    expect(addToGroupLink(cfg(false), 'bashorat')).toBe(
      'https://t.me/davra_bot?startgroup=bashorat',
    );
    expect(addToChannelLink(cfg(false))).toBe(
      'https://t.me/davra_bot?startchannel&admin=post_messages+edit_messages',
    );
  });
});
