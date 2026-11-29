import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { randomUUID } from 'node:crypto';

import { AppConfigService } from '../../../../config/app-config.service.js';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import type { AdminAccessTokenClaims } from '../admin-auth.types.js';

const ROLES = new Set<string>(Object.values(AdminRole));

/** Issues and validates short-lived, DPoP-bound (cnf.jkt) admin access tokens. */
@Injectable()
export class AdminTokenService {
  private readonly key: Uint8Array;

  constructor(private readonly config: AppConfigService) {
    this.key = new TextEncoder().encode(config.get('ADMIN_ACCESS_TOKEN_SECRET'));
  }

  get ttlSeconds(): number {
    return this.config.get('ADMIN_ACCESS_TOKEN_TTL_SECONDS');
  }

  sign(claims: AdminAccessTokenClaims): Promise<string> {
    return new SignJWT({ sid: claims.sid, role: claims.role, cnf: claims.cnf })
      .setProtectedHeader({ alg: 'HS256', typ: 'at+jwt' })
      .setSubject(claims.sub)
      .setIssuer(this.config.get('ADMIN_JWT_ISSUER'))
      .setAudience(this.config.get('ADMIN_JWT_AUDIENCE'))
      .setJti(randomUUID())
      .setIssuedAt()
      .setExpirationTime(`${this.ttlSeconds}s`)
      .sign(this.key);
  }

  /** Returns the claims, or null for any invalid / expired / malformed token. */
  async verify(token: string): Promise<AdminAccessTokenClaims | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, {
        algorithms: ['HS256'],
        typ: 'at+jwt',
        issuer: this.config.get('ADMIN_JWT_ISSUER'),
        audience: this.config.get('ADMIN_JWT_AUDIENCE'),
      });
      const { sub, sid, role, cnf } = payload as Record<string, unknown>;
      const jkt = (cnf as { jkt?: unknown } | undefined)?.jkt;
      if (typeof sub !== 'string' || typeof sid !== 'string' || typeof jkt !== 'string') return null;
      if (typeof role !== 'string' || !ROLES.has(role)) return null;
      return { sub, sid, role: role as AdminRole, cnf: { jkt } };
    } catch {
      return null;
    }
  }
}
