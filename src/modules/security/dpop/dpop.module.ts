import { Module } from '@nestjs/common';

import { DpopNonceService } from './dpop-nonce.service.js';
import { DpopReplayRepository } from './dpop-replay.repository.js';
import { DpopService } from './dpop.service.js';

@Module({
  providers: [DpopService, DpopNonceService, DpopReplayRepository],
  exports: [DpopService],
})
export class DpopModule {}
