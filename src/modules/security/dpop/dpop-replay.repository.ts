import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../../../database/prisma.service.js';
import { Prisma } from '../../../generated/prisma/client.js';

/** Postgres-backed one-time-use store for DPoP proof `jti` values. */
@Injectable()
export class DpopReplayRepository implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DpopReplayRepository.name);
  private pruneTimer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  /** Records the jti. Returns false if this (jkt, jti) pair was already seen. */
  async markUsed(jkt: string, jti: string, expiresAt: Date): Promise<boolean> {
    try {
      await this.prisma.dpopProofJti.create({ data: { jkt, jti, expiresAt } });
      return true;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false;
      throw err;
    }
  }

  async prune(): Promise<number> {
    const { count } = await this.prisma.dpopProofJti.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    return count;
  }

  onModuleInit(): void {
    this.pruneTimer = setInterval(() => {
      this.prune().catch((e: unknown) => this.logger.warn(`DPoP jti prune failed: ${String(e)}`));
    }, 10 * 60_000);
    this.pruneTimer.unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.pruneTimer);
  }
}
