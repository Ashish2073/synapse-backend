import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import type { ClientContext } from '../../../../common/utils/request-context.util.js';
import { AdminAuditAction, AdminAuditService } from '../../audit/admin-audit.service.js';
import type { AuthenticatedAdmin } from '../../auth/admin-auth.types.js';
import { AdminSessionRepository } from '../../auth/repositories/admin-session.repository.js';
import { PasswordService } from '../../auth/services/password.service.js';
import { CreateAdminDto } from '../dto/create-admin.dto.js';
import { AdminsRepository } from '../repositories/admins.repository.js';
import { toAdminView, type AdminView } from '../views/admin.view.js';

@Injectable()
export class AdminsService {
  constructor(
    private readonly admins: AdminsRepository,
    private readonly sessions: AdminSessionRepository,
    private readonly passwords: PasswordService,
    private readonly audit: AdminAuditService,
  ) {}

  async list(): Promise<AdminView[]> {
    return (await this.admins.list()).map(toAdminView);
  }

  async create(dto: CreateAdminDto, actor?: AuthenticatedAdmin, ctx?: ClientContext): Promise<AdminView> {
    const email = dto.email.trim().toLowerCase();
    if (await this.admins.findByEmail(email)) throw new ConflictException('An admin with this email already exists');
    const admin = await this.admins.create({
      email,
      fullName: dto.fullName,
      role: dto.role,
      passwordHash: await this.passwords.hash(dto.password),
    });
    await this.audit.record(AdminAuditAction.ADMIN_CREATED, {
      adminId: actor?.id ?? null,
      ctx,
      metadata: { createdAdminId: admin.id, role: admin.role, via: actor ? 'api' : 'cli' },
    });
    return toAdminView(admin);
  }

  async setActive(id: string, isActive: boolean, actor: AuthenticatedAdmin, ctx: ClientContext): Promise<AdminView> {
    if (id === actor.id && !isActive) throw new BadRequestException('You cannot deactivate your own account');
    if (!(await this.admins.findById(id))) throw new NotFoundException('Admin not found');
    const admin = await this.admins.setActive(id, isActive);
    if (!isActive) await this.sessions.revokeAllForAdmin(id, 'admin_deactivated');
    await this.audit.record(AdminAuditAction.ADMIN_STATUS_CHANGED, {
      adminId: actor.id,
      ctx,
      metadata: { targetAdminId: id, isActive },
    });
    return toAdminView(admin);
  }
}
