import type { Admin, AdminSession } from '../../../../generated/prisma/client.js';
import { toAdminView, type AdminView } from '../../admins/views/admin.view.js';

export interface TokenResponseView {
  access_token: string;
  token_type: 'DPoP';
  expires_in: number;
  session_id: string;
  admin: AdminView;
}

export function toTokenResponse(accessToken: string, expiresIn: number, session: AdminSession, admin: Admin): TokenResponseView {
  return {
    access_token: accessToken,
    token_type: 'DPoP',
    expires_in: expiresIn,
    session_id: session.id,
    admin: toAdminView(admin),
  };
}

export interface SessionView {
  id: string;
  current: boolean;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
  absoluteExpiresAt: string;
  userAgent: string | null;
  ipAddress: string | null;
}

export function toSessionView(s: AdminSession, currentSessionId: string): SessionView {
  return {
    id: s.id,
    current: s.id === currentSessionId,
    createdAt: s.createdAt.toISOString(),
    lastUsedAt: s.lastUsedAt?.toISOString() ?? null,
    expiresAt: s.expiresAt.toISOString(),
    absoluteExpiresAt: s.absoluteExpiresAt.toISOString(),
    userAgent: s.userAgent,
    ipAddress: s.ipAddress,
  };
}
