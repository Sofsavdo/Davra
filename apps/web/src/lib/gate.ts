import { api } from './api';

export interface GateChannel {
  taskId: string;
  /** `@username` or a `-100…` id. */
  channel: string;
  /** The link to open (an invite link for a closed channel). */
  url: string;
  titles: Record<string, string>;
  /** XP the person gets for joining (granted once). */
  xp: number;
  passed: boolean;
}

export interface GateStatus {
  required: boolean;
  channels: GateChannel[];
}

export const gateApi = {
  status: () => api<GateStatus>('GET', '/gate/status'),
  check: (taskId: string) => api<{ passed: boolean }>('POST', '/gate/check', { taskId }),
};
