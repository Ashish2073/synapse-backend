import { Module } from '@nestjs/common';

import { AdminAuditModule } from '../audit/admin-audit.module.js';
import { AdminAuthModule } from '../auth/admin-auth.module.js';
import { AdminsController } from './controllers/admins.controller.js';
import { AdminsRepository } from './repositories/admins.repository.js';
import { AdminsService } from './services/admins.service.js';

@Module({
  imports: [AdminAuthModule, AdminAuditModule],
  controllers: [AdminsController],
  providers: [AdminsService, AdminsRepository],
  exports: [AdminsService],
})
export class AdminsModule {}
