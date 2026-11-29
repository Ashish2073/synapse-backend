import { Injectable } from '@nestjs/common';

import type { ClientContext } from '../../../../common/utils/request-context.util.js';
import { PrismaService } from '../../../../database/prisma.service.js';
import type { Admin, AdminSession } from '../../../../generated/prisma/client.js';

export type SessionWithAdmin = AdminSession & { admin: Admin };

export type RotateResult =
  | { status: 'rotated'; session: SessionWithAdmin }
  | { status: 'not_found' }
  | { status: 'reused'; sessionId: string; adminId: string }
  | { status: 'expired'; sessionId: string; adminId: string }
  | { status: 'key_mismatch'; sessionId: string; adminId: string }
  | { status: 'inactive'; sessionId: string; adminId: string };

/** Persistence for admin sessions and their rotating refresh tokens. */
@Injectable()
export class AdminSessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(input: {
    adminId: string;
    dpopJkt: string;
    ctx: ClientContext;
    refreshTokenHash: string;
    refreshExpiresAt: Date;
    absoluteExpiresAt: Date;
  }): Promise<AdminSession> {
    return this.prisma.adminSession.create({
      data: {
        adminId: input.adminId,
        dpopJkt: input.dpopJkt,
        userAgent: input.ctx.userAgent,
        ipAddress: input.ctx.ipAddress,
        lastUsedAt: new Date(),
        expiresAt: input.refreshExpiresAt,
        absoluteExpiresAt: input.absoluteExpiresAt,
        refreshTokens: {
          create: { tokenHash: input.refreshTokenHash, expiresAt: input.refreshExpiresAt },
        },
      },
    });
  }

  /** An active session = not revoked and within its absolute lifetime. */
  findActive(sessionId: string): Promise<SessionWithAdmin | null> {
    return this.prisma.adminSession.findFirst({
      where: { id: sessionId, revokedAt: null, absoluteExpiresAt: { gt: new Date() } },
      include: { admin: true },
    });
  }

  listActiveForAdmin(adminId: string): Promise<AdminSession[]> {
    const now = new Date();
    return this.prisma.adminSession.findMany({
      where: { adminId, revokedAt: null, expiresAt: { gt: now }, absoluteExpiresAt: { gt: now } },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  async touch(sessionId: string): Promise<void> {
    // Only write when stale, to avoid a DB write on every request.
    await this.prisma.adminSession.updateMany({
      where: { id: sessionId, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: new Date(Date.now() - 60_000) } }] },
      data: { lastUsedAt: new Date() },
    });
  }

  /** Revokes a session and all of its refresh tokens. Returns false if nothing was revoked. */
  async revoke(sessionId: string, reason: string, adminId?: string): Promise<boolean> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.adminSession.updateMany({
        where: { id: sessionId, revokedAt: null, ...(adminId ? { adminId } : {}) },
        data: { revokedAt: now, revokedReason: reason },
      });
      await tx.adminRefreshToken.updateMany({ where: { sessionId, revokedAt: null }, data: { revokedAt: now } });
      return count > 0;
    });
  }

  async revokeAllForAdmin(adminId: string, reason: string, exceptSessionId?: string): Promise<number> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const where = { adminId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) };
      const sessions = await tx.adminSession.findMany({ where, select: { id: true } });
      const ids = sessions.map((s) => s.id);
      if (ids.length === 0) return 0;
      await tx.adminSession.updateMany({ where: { id: { in: ids } }, data: { revokedAt: now, revokedReason: reason } });
      await tx.adminRefreshToken.updateMany({ where: { sessionId: { in: ids }, revokedAt: null }, data: { revokedAt: now } });
      return ids.length;
    });
  }

  /**
   * Single-use refresh token rotation. The old token is consumed with a conditional update,
   * so two concurrent refreshes with the same token cannot both succeed; the loser is treated as reuse.
   */
  async rotateRefreshToken(input: {
    tokenHash: string;
    dpopJkt: string;
    newTokenHash: string;
    refreshTtlMs: number;
  }): Promise<RotateResult> {
    return this.prisma.$transaction(async (tx): Promise<RotateResult> => {
      const now = new Date();
      const token = await tx.adminRefreshToken.findUnique({
        where: { tokenHash: input.tokenHash },
        include: { session: { include: { admin: true } } },
      });
      if (!token) return { status: 'not_found' };

      const { session } = token;
      const ids = { sessionId: session.id, adminId: session.adminId };

      if (token.usedAt || token.revokedAt) return { status: 'reused', ...ids };
      if (session.revokedAt || token.expiresAt <= now || session.expiresAt <= now || session.absoluteExpiresAt <= now) {
        return { status: 'expired', ...ids };
      }
      if (session.dpopJkt !== input.dpopJkt) return { status: 'key_mismatch', ...ids };
      if (!session.admin.isActive) return { status: 'inactive', ...ids };

      const consumed = await tx.adminRefreshToken.updateMany({
        where: { id: token.id, usedAt: null, revokedAt: null },
        data: { usedAt: now },
      });
      if (consumed.count !== 1) return { status: 'reused', ...ids };

      const expiresAt = new Date(Math.min(now.getTime() + input.refreshTtlMs, session.absoluteExpiresAt.getTime()));
      const next = await tx.adminRefreshToken.create({
        data: { sessionId: session.id, tokenHash: input.newTokenHash, expiresAt },
      });
      await tx.adminRefreshToken.update({ where: { id: token.id }, data: { replacedByTokenId: next.id } });
      const updated = await tx.adminSession.update({
        where: { id: session.id },
        data: { expiresAt, lastUsedAt: now },
        include: { admin: true },
      });
      return { status: 'rotated', session: updated };
    });
  }
}
