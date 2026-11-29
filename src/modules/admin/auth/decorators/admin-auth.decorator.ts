import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';

import type { AdminRole } from '../../../../generated/prisma/enums.js';
import { AdminAuthGuard } from '../guards/admin-auth.guard.js';
import { AdminRolesGuard } from '../guards/admin-roles.guard.js';
import { ADMIN_ROLES_KEY } from './admin-roles.key.js';

export { ADMIN_ROLES_KEY };

/** Requires a valid DPoP-bound admin session; optionally restricts to the given roles. */
export function AdminAuth(...roles: AdminRole[]): MethodDecorator & ClassDecorator {
  return applyDecorators(SetMetadata(ADMIN_ROLES_KEY, roles), UseGuards(AdminAuthGuard, AdminRolesGuard));
}
