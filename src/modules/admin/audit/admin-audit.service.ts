import { Injectable, Logger } from '@nestjs/common';

import type { ClientContext } from '../../../common/utils/request-context.util.js';
import { PrismaService } from '../../../database/prisma.service.js';
import type { Prisma } from '../../../generated/prisma/client.js';

export const AdminAuditAction = {
  LOGIN_SUCCEEDED: 'auth.login.succeeded',
  LOGIN_FAILED: 'auth.login.failed',
  ACCOUNT_LOCKED: 'auth.account.locked',
  TOKEN_REFRESHED: 'auth.token.refreshed',
  REFRESH_REUSE_DETECTED: 'auth.refresh.reuse_detected',
  REFRESH_KEY_MISMATCH: 'auth.refresh.dpop_key_mismatch',
  LOGOUT: 'auth.logout',
  LOGOUT_ALL: 'auth.logout_all',
  SESSION_REVOKED: 'auth.session.revoked',
  PASSWORD_CHANGED: 'auth.password.changed',
  ADMIN_CREATED: 'admins.created',
  ADMIN_STATUS_CHANGED: 'admins.status_changed',
} as const;
export type AdminAuditAction = (typeof AdminAuditAction)[keyof typeof AdminAuditAction];

@Injectable()
export class AdminAuditService {
  private readonly logger = new Logger(AdminAuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** Best effort: auditing must never break the request that triggered it. */
  async record(
    action: AdminAuditAction,
    opts: { adminId?: string | null; ctx?: ClientContext; metadata?: Prisma.InputJsonObject } = {},
  ): Promise<void> {
    try {
      await this.prisma.adminAuditLog.create({
        data: {
          action,
          adminId: opts.adminId ?? null,
          ipAddress: opts.ctx?.ipAddress ?? null,
          userAgent: opts.ctx?.userAgent ?? null,
          metadata: opts.metadata,
        },
      });
    } catch (err) {
      this.logger.warn(`Failed to write audit log ${action}: ${String(err)}`);
    }
  }
}
