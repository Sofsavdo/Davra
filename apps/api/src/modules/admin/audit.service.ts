import { Injectable } from '@nestjs/common';
import { type Prisma } from '../../generated/prisma/client';
import { clientIp } from '../../common/request';
import { PrismaService } from '../../prisma/prisma.service';
import { type AdminRequest } from './admin.types';

export interface AuditEntry {
  action: string;
  targetType?: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  kind?: 'audit' | 'security';
}

type Db = Pick<PrismaService, 'auditLog'> | Prisma.TransactionClient;

const SECRET_KEY = /password|secret|token|hash|totp|code/i;

/** Drops secret-looking fields so the journal never stores credentials. */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return depth > 4 ? '[deep]' : value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    if (depth > 4) return '[deep]';
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        SECRET_KEY.test(k) ? '[redacted]' : redact(v, depth + 1),
      ]),
    );
  }
  return value;
}

/** Append-only journal of admin actions with the old and new value (TZ 8.2.13). */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(req: AdminRequest, entry: AuditEntry, db: Db = this.prisma): Promise<void> {
    req.auditRecorded = true;
    await db.auditLog.create({
      data: {
        kind: entry.kind ?? 'audit',
        actorAdminId: req.admin?.id ?? null,
        actorEmail: req.admin?.email ?? null,
        action: entry.action,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        before: (redact(entry.before) ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (redact(entry.after) ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: clientIp(req).slice(0, 64),
      },
    });
  }

  /** Events with no signed-in admin (failed sign-ins, forbidden attempts). */
  async security(
    action: string,
    info: { adminId?: string | null; email?: string | null; ip?: string; detail?: unknown },
  ): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        kind: 'security',
        actorAdminId: info.adminId ?? null,
        actorEmail: info.email ?? null,
        action,
        after: (redact(info.detail) ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: info.ip?.slice(0, 64) ?? null,
      },
    });
  }
}
