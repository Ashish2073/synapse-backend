import { Module } from '@nestjs/common';

import { DpopModule } from '../../security/dpop/dpop.module.js';
import { AdminAuditModule } from '../audit/admin-audit.module.js';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminAuthGuard } from './admin-auth.guard.js';
import { AdminRolesGuard } from './admin-roles.guard.js';
import { AdminCredentialsRepository } from './admin-credentials.repository.js';
import { AdminSessionRepository } from './admin-session.repository.js';
import { AdminAuthService } from './admin-auth.service.js';
import { AdminTokenService } from './admin-token.service.js';
import { PasswordService } from './password.service.js';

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
