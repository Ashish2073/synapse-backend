import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import type { AdminRole } from '../../../../generated/prisma/enums.js';
import { ADMIN_ROLES_KEY } from '../decorators/admin-roles.key.js';

@Injectable()
export class AdminRolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<AdminRole[] | undefined>(ADMIN_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;
    const admin = context.switchToHttp().getRequest<Request>().admin;
    if (!admin || !roles.includes(admin.role)) {
      throw new ForbiddenException({ statusCode: 403, error: 'insufficient_role', error_description: 'Insufficient role' });
    }
    return true;
  }
}
