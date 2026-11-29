import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import type { Request } from 'express';

import { clientContext } from '../../../../common/utils/request-context.util.js';
import { AdminRole } from '../../../../generated/prisma/enums.js';
import type { AuthenticatedAdmin } from '../../auth/admin-auth.types.js';
import { AdminAuth } from '../../auth/decorators/admin-auth.decorator.js';
import { CurrentAdmin } from '../../auth/decorators/current-admin.decorator.js';
import { CreateAdminDto } from '../dto/create-admin.dto.js';
import { UpdateAdminStatusDto } from '../dto/update-admin-status.dto.js';
import { AdminsService } from '../services/admins.service.js';
import type { AdminView } from '../views/admin.view.js';

@Controller('admin/admins')
export class AdminsController {
  constructor(private readonly admins: AdminsService) {}

  @Get()
  @AdminAuth(AdminRole.SUPER_ADMIN, AdminRole.ADMIN)
  list(): Promise<AdminView[]> {
    return this.admins.list();
  }

  @Post()
  @AdminAuth(AdminRole.SUPER_ADMIN)
  create(@Body() dto: CreateAdminDto, @CurrentAdmin() actor: AuthenticatedAdmin, @Req() req: Request): Promise<AdminView> {
    return this.admins.create(dto, actor, clientContext(req));
  }

  @Patch(':id/status')
  @AdminAuth(AdminRole.SUPER_ADMIN)
  setStatus(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAdminStatusDto,
    @CurrentAdmin() actor: AuthenticatedAdmin,
    @Req() req: Request,
  ): Promise<AdminView> {
    return this.admins.setActive(id, dto.isActive, actor, clientContext(req));
  }
}
