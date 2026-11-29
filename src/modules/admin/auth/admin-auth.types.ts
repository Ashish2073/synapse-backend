import type { AdminRole } from '../../../generated/prisma/enums.js';

/** Identity attached to `req.admin` by AdminAuthGuard. */
export interface AuthenticatedAdmin {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  sessionId: string;
  dpopJkt: string;
}

export interface AdminAccessTokenClaims {
  sub: string;
  sid: string;
  role: AdminRole;
  cnf: { jkt: string };
}

declare module 'express-serve-static-core' {
  interface Request {
    admin?: AuthenticatedAdmin;
  }
}
