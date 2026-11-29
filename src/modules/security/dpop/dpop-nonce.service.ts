import { Injectable } from '@nestjs/common';

import { AppConfigService } from '../../../config/app-config.service.js';
import { hmacBase64Url, safeEqual } from '../../../common/utils/crypto.util.js';

/**
 * Stateless server-issued DPoP nonces (RFC 9449 section 8).
 * nonce = <window>.<HMAC(secret, window)>; the current and previous window are accepted,
 * so a nonce lives between TTL and 2*TTL seconds and needs no storage.
 */
@Injectable()
export class DpopNonceService {
  constructor(private readonly config: AppConfigService) {}

  get required(): boolean {
    return this.config.get('DPOP_REQUIRE_NONCE');
  }

  issue(now = Date.now()): string {
    return this.forWindow(this.window(now));
  }

  isValid(nonce: unknown, now = Date.now()): boolean {
    if (typeof nonce !== 'string' || nonce.length > 128) return false;
    const current = this.window(now);
    return [current, current - 1].some((w) => safeEqual(nonce, this.forWindow(w)));
  }

  private window(now: number): number {
    return Math.floor(now / 1000 / this.config.get('DPOP_NONCE_TTL_SECONDS'));
  }

  private forWindow(window: number): string {
    const w = window.toString(36);
    return `${w}.${hmacBase64Url(this.config.get('DPOP_NONCE_SECRET'), `dpop-nonce:${w}`)}`;
  }
}
