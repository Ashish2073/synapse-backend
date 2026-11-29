import { Module } from '@nestjs/common';

import { AdminsModule } from './admins/admins.module.js';
import { AdminAuthModule } from './auth/admin-auth.module.js';

/** Admin section: authentication (DPoP) + admin account management. */
@Module({
  imports: [AdminAuthModule, AdminsModule],
})
export class AdminModule {}
