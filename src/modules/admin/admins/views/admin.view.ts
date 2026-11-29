import type { Admin } from '../../../../generated/prisma/client.js';

/** Public representation of an admin. Never exposes the password hash or lockout counters. */
export interface AdminView {
  id: string;
  email: string;
  fullName: string;
  role: Admin['role'];
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export function toAdminView(a: Admin): AdminView {
  return {
    id: a.id,
    email: a.email,
    fullName: a.fullName,
    role: a.role,
    isActive: a.isActive,
    lastLoginAt: a.lastLoginAt?.toISOString() ?? null,
    createdAt: a.createdAt.toISOString(),
  };
}
