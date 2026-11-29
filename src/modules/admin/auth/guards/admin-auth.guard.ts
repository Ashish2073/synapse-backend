import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';

import { DpopService } from '../../../security/dpop/dpop.service.js';
import { resourceAuthError, resourceDpopError } from '../dpop-http.util.js';
import { AdminSessionRepository } from '../repositories/admin-session.repository.js';
import { AdminTokenService } from '../services/admin-token.service.js';

/**
 * Authenticates `Authorization: DPoP <access_token>` + `DPoP: <proof>`:
 *  1. access token signature, issuer, audience, expiry
 *  2. DPoP proof (htm/htu/iat/jti, ath = hash of this access token)
 *  3. proof key thumbprint === token cnf.jkt === session.dpopJkt
 *  4. session still active and admin still enabled (immediate revocation)
 */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: AdminTokenService,
    private readonly dpop: DpopService,
    private readonly sessions: AdminSessionRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const authz = req.get('authorization') ?? '';
    const [scheme, accessToken, ...rest] = authz.split(' ');
    if (!scheme || !accessToken || rest.length > 0) {
      throw resourceAuthError(this.dpop, 'invalid_token', 'Missing DPoP access token');
    }
    if (scheme.toLowerCase() !== 'dpop') {
      // A DPoP-bound token sent as Bearer is a downgrade attempt (RFC 9449 7.2).
      throw resourceAuthError(this.dpop, 'invalid_token', 'Access token must use the DPoP authorization scheme');
    }

    const claims = await this.tokens.verify(accessToken);
    if (!claims) throw resourceAuthError(this.dpop, 'invalid_token', 'Access token is invalid or expired');

    let proof;
    try {
      proof = await this.dpop.verify({
        header: req.headers['dpop'],
        method: req.method,
        url: req.originalUrl,
        accessToken,
      });
    } catch (err) {
      throw resourceDpopError(err, this.dpop);
    }

    if (proof.jkt !== claims.cnf.jkt) {
      throw resourceAuthError(this.dpop, 'invalid_token', 'Access token is not bound to this DPoP key');
    }

    const session = await this.sessions.findActive(claims.sid);
    if (!session || session.adminId !== claims.sub || session.dpopJkt !== proof.jkt || !session.admin.isActive) {
      throw resourceAuthError(this.dpop, 'invalid_token', 'Session is no longer active');
    }

    void this.sessions.touch(session.id).catch(() => undefined);

    req.admin = {
      id: session.admin.id,
      email: session.admin.email,
      fullName: session.admin.fullName,
      role: session.admin.role,
      sessionId: session.id,
      dpopJkt: proof.jkt,
    };

    const nonce = this.dpop.nextNonce();
    if (nonce) res.setHeader('DPoP-Nonce', nonce);
    return true;
  }
}
