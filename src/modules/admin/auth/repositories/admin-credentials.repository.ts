import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../../../database/prisma.service.js';
import type { Admin } from '../../../../generated/prisma/client.js';

@Injectable()
export class AdminCredentialsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<Admin | null> {
    return this.prisma.admin.findUnique({ where: { email: email.trim().toLowerCase() } });
  }

  findById(id: string): Promise<Admin | null> {
    return this.prisma.admin.findUnique({ where: { id } });
  }

  /** Atomically counts a failure; locks the account once the threshold is hit. Returns true if it locked. */
  async recordFailedLogin(adminId: string, maxAttempts: number, lockoutMinutes: number): Promise<boolean> {
    const updated = await this.prisma.admin.update({
      where: { id: adminId },
      data: { failedLoginAttempts: { increment: 1 } },
      select: { failedLoginAttempts: true },
    });
    if (updated.failedLoginAttempts < maxAttempts) return false;
    await this.prisma.admin.update({
      where: { id: adminId },
      data: { failedLoginAttempts: 0, lockedUntil: new Date(Date.now() + lockoutMinutes * 60_000) },
    });
    return true;
  }

  async recordSuccessfulLogin(adminId: string, rehashedPassword?: string): Promise<void> {
    await this.prisma.admin.update({
      where: { id: adminId },
      data: {
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        ...(rehashedPassword ? { passwordHash: rehashedPassword } : {}),
      },
    });
  }

  async updatePassword(adminId: string, passwordHash: string): Promise<void> {
    await this.prisma.admin.update({
      where: { id: adminId },
      data: { passwordHash, passwordChangedAt: new Date() },
    });
  }
}
