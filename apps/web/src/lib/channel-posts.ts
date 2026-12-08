import { api } from './api';

export interface ChannelPost {
  id: string;
  quizPublicId: string;
  channelName: string;
  channelTitle: string | null;
  status: 'active' | 'stopped' | 'broken';
  lastError: string | null;
  createdAt: string;
}

export const channelPostsApi = {
  list: () => api<ChannelPost[]>('GET', '/channel-posts'),
  create: (channel: string, quizPublicId: string) =>
    api<ChannelPost>('POST', '/channel-posts', { channel, quizPublicId }),
  stop: (id: string) => api<ChannelPost>('DELETE', `/channel-posts/${id}`),
};
