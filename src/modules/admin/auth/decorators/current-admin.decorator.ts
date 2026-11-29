import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

import type { AuthenticatedAdmin } from '../admin-auth.types.js';

export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthenticatedAdmin => {
  const admin = ctx.switchToHttp().getRequest<Request>().admin;
  if (!admin) throw new Error('CurrentAdmin used on a route without @AdminAuth()');
  return admin;
});
