import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../../database/prisma.service.js';
import type { Admin, AdminRole } from '../../../../generated/prisma/client.js';

@Injectable()
export class AdminsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<Admin[]> {
    return this.prisma.admin.findMany({ orderBy: { createdAt: 'asc' } });
  }

  findById(id: string): Promise<Admin | null> {
    return this.prisma.admin.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<Admin | null> {
    return this.prisma.admin.findUnique({ where: { email } });
  }

  create(data: { email: string; fullName: string; passwordHash: string; role: AdminRole }): Promise<Admin> {
    return this.prisma.admin.create({ data });
  }

  setActive(id: string, isActive: boolean): Promise<Admin> {
    return this.prisma.admin.update({ where: { id }, data: { isActive } });
  }
}
