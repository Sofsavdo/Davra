import { type AppRequest } from '../../common/request';

export interface AdminPrincipal {
  id: string;
  email: string;
  displayName: string;
  sessionId: string;
  roles: string[];
  permissions: ReadonlySet<string>;
  mustChangePassword: boolean;
  /** Set for sponsor cabinet users; every cabinet query is scoped to it (TZ 5.3). */
  sponsorId: string | null;
}

export interface AdminRequest extends AppRequest {
  admin?: AdminPrincipal;
  /** Set once a handler wrote its own audit entry, so the interceptor does not add a generic one. */
  auditRecorded?: boolean;
}
