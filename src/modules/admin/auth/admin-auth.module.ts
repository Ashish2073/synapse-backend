import { Module } from '@nestjs/common';

import { DpopModule } from '../../security/dpop/dpop.module.js';
import { AdminAuditModule } from '../audit/admin-audit.module.js';
import { AdminAuthController } from './controllers/admin-auth.controller.js';
import { AdminAuthGuard } from './guards/admin-auth.guard.js';
import { AdminRolesGuard } from './guards/admin-roles.guard.js';
import { AdminCredentialsRepository } from './repositories/admin-credentials.repository.js';
import { AdminSessionRepository } from './repositories/admin-session.repository.js';
import { AdminAuthService } from './services/admin-auth.service.js';
import { AdminTokenService } from './services/admin-token.service.js';
import { PasswordService } from './services/password.service.js';

@Module({
  imports: [DpopModule, AdminAuditModule],
  controllers: [AdminAuthController],
  providers: [
    AdminAuthService,
    AdminTokenService,
    PasswordService,
    AdminCredentialsRepository,
    AdminSessionRepository,
    AdminAuthGuard,
    AdminRolesGuard,
  ],
  // Exported so other admin modules can use @AdminAuth() and hash passwords.
  exports: [DpopModule, AdminTokenService, AdminSessionRepository, AdminAuthGuard, AdminRolesGuard, PasswordService],
})
export class AdminAuthModule {}
