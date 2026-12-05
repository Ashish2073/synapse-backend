import { Module } from '@nestjs/common';

import { AdminAuditModule } from '../audit/admin-audit.module.js';
import { AdminAuthModule } from '../auth/admin-auth.module.js';
import { AdminsController } from './admins.controller.js';
import { AdminsRepository } from './admins.repository.js';
import { AdminsService } from './admins.service.js';

@Module({
  imports: [AdminAuthModule, AdminAuditModule],
  controllers: [AdminsController],
  providers: [AdminsService, AdminsRepository],
  exports: [AdminsService],
})
export class AdminsModule {}
