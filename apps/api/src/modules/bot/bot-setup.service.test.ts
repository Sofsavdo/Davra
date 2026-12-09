import { type ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';
import { BotSetupService } from './bot-setup.service';
import { type BotService } from './bot.service';

function make(env: Record<string, string>) {
  const api = {
    setWebhook: vi.fn().mockResolvedValue(true),
    setMyCommands: vi.fn().mockResolvedValue(true),
    setMyDescription: vi.fn().mockResolvedValue(true),
    setMyShortDescription: vi.fn().mockResolvedValue(true),
    setChatMenuButton: vi.fn().mockResolvedValue(true),
  };
  const config = { get: (k: string) => env[k] } as unknown as ConfigService<never, true>;
  const service = new BotSetupService({ bot: { api } } as unknown as BotService, config);
  return { api, service };
}

describe('BotSetupService', () => {
  const base = {
    TELEGRAM_BOT_MODE: 'webhook',
    WEB_BASE_URL: 'https://davra.example/',
    TELEGRAM_WEBHOOK_SECRET: 'secret-secret-secret',
  };

  it('registers the webhook with the secret and the command menu', async () => {
    const { api, service } = make(base);
    await service.onApplicationBootstrap();
    expect(api.setWebhook).toHaveBeenCalledWith(
      'https://davra.example/api/v1/webhooks/telegram',
      expect.objectContaining({ secret_token: 'secret-secret-secret' }),
    );
    expect(api.setMyCommands).toHaveBeenCalledTimes(4);
  });

  it('sets descriptions per language and the menu button, and survives a profile failure', async () => {
    const { api, service } = make(base);
    await service.onApplicationBootstrap();
    expect(api.setMyDescription).toHaveBeenCalledTimes(4);
    expect(api.setMyShortDescription).toHaveBeenCalledTimes(4);
    expect(api.setChatMenuButton).toHaveBeenCalledWith({
      menu_button: expect.objectContaining({ type: 'web_app' }),
    });
    api.setMyDescription.mockRejectedValue(new Error('400'));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
  });

  it('does nothing outside webhook mode or on a non-https URL', async () => {
    const off = make({ ...base, TELEGRAM_BOT_MODE: 'off' });
    await off.service.onApplicationBootstrap();
    expect(off.api.setWebhook).not.toHaveBeenCalled();
    const http = make({ ...base, WEB_BASE_URL: 'http://localhost:3000' });
    await http.service.onApplicationBootstrap();
    expect(http.api.setWebhook).not.toHaveBeenCalled();
  });

  it('never throws when Telegram refuses', async () => {
    const { api, service } = make(base);
    api.setWebhook.mockRejectedValue(new Error('401'));
    await expect(service.onApplicationBootstrap()).resolves.toBeUndefined();
  });
});
