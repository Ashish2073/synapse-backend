import { HttpStatus, Injectable } from '@nestjs/common';

import { AuthHttpException } from '../../../../common/errors/auth-http.exception.js';
import { randomToken, sha256Hex } from '../../../../common/utils/crypto.util.js';
import type { ClientContext } from '../../../../common/utils/request-context.util.js';
import { AppConfigService } from '../../../../config/app-config.service.js';
import { AdminAuditAction, AdminAuditService } from '../../audit/admin-audit.service.js';
import type { AuthenticatedAdmin } from '../admin-auth.types.js';
import { AdminCredentialsRepository } from '../repositories/admin-credentials.repository.js';
import { AdminSessionRepository } from '../repositories/admin-session.repository.js';
import { toSessionView, toTokenResponse, type SessionView, type TokenResponseView } from '../views/auth.view.js';
import { AdminTokenService } from './admin-token.service.js';
import { PasswordService } from './password.service.js';

const DAY_MS = 86_400_000;

export interface IssuedTokens {
  body: TokenResponseView;
  refreshToken: string;
  refreshExpiresAt: Date;
}

function invalidCredentials(): AuthHttpException {
  return new AuthHttpException(HttpStatus.UNAUTHORIZED, 'invalid_credentials', 'Invalid email or password');
}

function invalidGrant(description = 'Refresh token is invalid or expired'): AuthHttpException {
  return new AuthHttpException(HttpStatus.UNAUTHORIZED, 'invalid_grant', description);
}

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly config: AppConfigService,
    private readonly credentials: AdminCredentialsRepository,
    private readonly sessions: AdminSessionRepository,
    private readonly passwords: PasswordService,
    private readonly tokens: AdminTokenService,
    private readonly audit: AdminAuditService,
  ) {}

  /** Password login. The new session is bound to the DPoP key that signed the login proof. */
  async login(email: string, password: string, dpopJkt: string, ctx: ClientContext): Promise<IssuedTokens> {
    const admin = await this.credentials.findByEmail(email);

    if (!admin) {
      await this.passwords.verifyDummy(password);
      await this.audit.record(AdminAuditAction.LOGIN_FAILED, { ctx, metadata: { reason: 'unknown_email' } });
      throw invalidCredentials();
    }

    if (admin.lockedUntil && admin.lockedUntil > new Date()) {
      await this.passwords.verifyDummy(password);
      await this.audit.record(AdminAuditAction.LOGIN_FAILED, { adminId: admin.id, ctx, metadata: { reason: 'locked' } });
      throw invalidCredentials();
    }

    if (!(await this.passwords.verify(admin.passwordHash, password))) {
      const locked = await this.credentials.recordFailedLogin(
        admin.id,
        this.config.get('ADMIN_MAX_FAILED_LOGINS'),
        this.config.get('ADMIN_LOCKOUT_MINUTES'),
      );
      await this.audit.record(locked ? AdminAuditAction.ACCOUNT_LOCKED : AdminAuditAction.LOGIN_FAILED, {
        adminId: admin.id,
        ctx,
        metadata: { reason: 'bad_password' },
      });
      throw invalidCredentials();
    }

    if (!admin.isActive) {
      await this.audit.record(AdminAuditAction.LOGIN_FAILED, { adminId: admin.id, ctx, metadata: { reason: 'inactive' } });
      throw invalidCredentials();
    }

    const rehash = this.passwords.needsRehash(admin.passwordHash) ? await this.passwords.hash(password) : undefined;
    await this.credentials.recordSuccessfulLogin(admin.id, rehash);

    const now = Date.now();
    const refreshToken = randomToken(32);
    const absoluteExpiresAt = new Date(now + this.config.get('ADMIN_SESSION_ABSOLUTE_TTL_DAYS') * DAY_MS);
    const refreshExpiresAt = new Date(
      Math.min(now + this.config.get('ADMIN_REFRESH_TOKEN_TTL_DAYS') * DAY_MS, absoluteExpiresAt.getTime()),
    );

    const session = await this.sessions.create({
      adminId: admin.id,
      dpopJkt,
      ctx,
      refreshTokenHash: sha256Hex(refreshToken),
      refreshExpiresAt,
      absoluteExpiresAt,
    });

    const accessToken = await this.tokens.sign({ sub: admin.id, sid: session.id, role: admin.role, cnf: { jkt: dpopJkt } });
    await this.audit.record(AdminAuditAction.LOGIN_SUCCEEDED, { adminId: admin.id, ctx, metadata: { sessionId: session.id } });

    return {
      body: toTokenResponse(accessToken, this.tokens.ttlSeconds, session, admin),
      refreshToken,
      refreshExpiresAt,
    };
  }

  /** Rotates the refresh token. The DPoP proof must be signed by the key the session was created with. */
  async refresh(refreshToken: string | undefined, dpopJkt: string, ctx: ClientContext): Promise<IssuedTokens> {
    if (!refreshToken) throw invalidGrant('Missing refresh token');

    const nextToken = randomToken(32);
    const result = await this.sessions.rotateRefreshToken({
      tokenHash: sha256Hex(refreshToken),
      dpopJkt,
      newTokenHash: sha256Hex(nextToken),
      refreshTtlMs: this.config.get('ADMIN_REFRESH_TOKEN_TTL_DAYS') * DAY_MS,
    });

    switch (result.status) {
      case 'not_found':
        throw invalidGrant();
      case 'reused':
        // A consumed token was replayed: assume theft and kill the whole session.
        await this.sessions.revoke(result.sessionId, 'refresh_token_reuse');
        await this.audit.record(AdminAuditAction.REFRESH_REUSE_DETECTED, {
          adminId: result.adminId,
          ctx,
          metadata: { sessionId: result.sessionId },
        });
        throw invalidGrant();
      case 'key_mismatch':
        await this.audit.record(AdminAuditAction.REFRESH_KEY_MISMATCH, {
          adminId: result.adminId,
          ctx,
          metadata: { sessionId: result.sessionId },
        });
        throw invalidGrant('Refresh token is not bound to this DPoP key');
      case 'inactive':
        await this.sessions.revoke(result.sessionId, 'admin_inactive');
        throw invalidGrant();
      case 'expired':
        throw invalidGrant();
      case 'rotated': {
        const { session } = result;
        const accessToken = await this.tokens.sign({
          sub: session.adminId,
          sid: session.id,
          role: session.admin.role,
          cnf: { jkt: session.dpopJkt },
        });
        await this.audit.record(AdminAuditAction.TOKEN_REFRESHED, {
          adminId: session.adminId,
          ctx,
          metadata: { sessionId: session.id },
        });
        return {
          body: toTokenResponse(accessToken, this.tokens.ttlSeconds, session, session.admin),
          refreshToken: nextToken,
          refreshExpiresAt: session.expiresAt,
        };
      }
    }
  }

  async logout(admin: AuthenticatedAdmin, ctx: ClientContext): Promise<void> {
    await this.sessions.revoke(admin.sessionId, 'logout');
    await this.audit.record(AdminAuditAction.LOGOUT, { adminId: admin.id, ctx, metadata: { sessionId: admin.sessionId } });
  }

  async logoutAll(admin: AuthenticatedAdmin, ctx: ClientContext): Promise<number> {
    const count = await this.sessions.revokeAllForAdmin(admin.id, 'logout_all');
    await this.audit.record(AdminAuditAction.LOGOUT_ALL, { adminId: admin.id, ctx, metadata: { revoked: count } });
    return count;
  }

  async listSessions(admin: AuthenticatedAdmin): Promise<SessionView[]> {
    const sessions = await this.sessions.listActiveForAdmin(admin.id);
    return sessions.map((s) => toSessionView(s, admin.sessionId));
  }

  async revokeSession(admin: AuthenticatedAdmin, sessionId: string, ctx: ClientContext): Promise<void> {
    const revoked = await this.sessions.revoke(sessionId, 'revoked_by_admin', admin.id);
    if (!revoked) {
      throw new AuthHttpException(HttpStatus.NOT_FOUND, 'not_found', 'Session not found');
    }
    await this.audit.record(AdminAuditAction.SESSION_REVOKED, { adminId: admin.id, ctx, metadata: { sessionId } });
  }

  /** Changes the password and signs out every other device. */
  async changePassword(admin: AuthenticatedAdmin, current: string, next: string, ctx: ClientContext): Promise<void> {
    const record = await this.credentials.findById(admin.id);
    if (!record || !(await this.passwords.verify(record.passwordHash, current))) {
      throw new AuthHttpException(HttpStatus.BAD_REQUEST, 'invalid_password', 'Current password is incorrect');
    }
    if (current === next) {
      throw new AuthHttpException(HttpStatus.BAD_REQUEST, 'invalid_password', 'New password must differ from the current one');
    }
    await this.credentials.updatePassword(admin.id, await this.passwords.hash(next));
    const revoked = await this.sessions.revokeAllForAdmin(admin.id, 'password_changed', admin.sessionId);
    await this.audit.record(AdminAuditAction.PASSWORD_CHANGED, { adminId: admin.id, ctx, metadata: { revokedSessions: revoked } });
  }
}
