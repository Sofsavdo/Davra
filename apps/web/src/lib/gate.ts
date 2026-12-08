import { api } from './api';

export interface GateChannel {
  campaignId: string;
  /** Public channel username with a leading `@`. */
  channel: string;
  passed: boolean;
}

export interface GateStatus {
  required: boolean;
  channels: GateChannel[];
}

export const gateApi = {
  status: () => api<GateStatus>('GET', '/gate/status'),
  check: (campaignId: string) => api<{ passed: boolean }>('POST', '/gate/check', { campaignId }),
};
