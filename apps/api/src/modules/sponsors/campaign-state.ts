import { type CampaignStatus } from '../../generated/prisma/client';

export type CampaignAction =
  'submit' | 'approve' | 'return' | 'reject' | 'start' | 'pause' | 'resume' | 'finish';

/** Campaign state machine (TZ 5.3): draft → submitted → approved → active ↔ paused → finished. */
const TRANSITIONS: Record<CampaignAction, { from: CampaignStatus[]; to: CampaignStatus }> = {
  submit: { from: ['draft', 'returned'], to: 'submitted' },
  approve: { from: ['submitted'], to: 'approved' },
  return: { from: ['submitted'], to: 'returned' },
  reject: { from: ['submitted'], to: 'rejected' },
  start: { from: ['approved'], to: 'active' },
  pause: { from: ['active'], to: 'paused' },
  resume: { from: ['paused'], to: 'active' },
  finish: { from: ['active', 'paused'], to: 'finished' },
};

export function nextStatus(from: CampaignStatus, action: CampaignAction): CampaignStatus | null {
  const rule = TRANSITIONS[action];
  return rule.from.includes(from) ? rule.to : null;
}

/** A sponsor edits a campaign only before it is under review or decided. */
export const SPONSOR_EDITABLE: CampaignStatus[] = ['draft', 'returned'];
