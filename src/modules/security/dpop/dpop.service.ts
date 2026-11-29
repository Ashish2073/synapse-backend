import { Injectable } from '@nestjs/common';
import {
  calculateJwkThumbprint,
  decodeProtectedHeader,
  EmbeddedJWK,
  errors as joseErrors,
  jwtVerify,
  type JWK,
  type JWTPayload,
} from 'jose';

import { AppConfigService } from '../../../config/app-config.service.js';
import { sha256Base64Url } from '../../../common/utils/crypto.util.js';
import { DpopNonceService } from './dpop-nonce.service.js';
import { DpopReplayRepository } from './dpop-replay.repository.js';
import {
  DPOP_SUPPORTED_ALGS,
  DpopProofError,
  type DpopVerifyInput,
  type VerifiedDpopProof,
} from './dpop.types.js';

const PRIVATE_JWK_MEMBERS = ['d', 'p', 'q', 'dp', 'dq', 'qi', 'oth', 'k'] as const;

/**
 * Validates DPoP proofs as described in RFC 9449 section 4.3:
 * single header, typ=dpop+jwt, asymmetric alg, signature by the embedded public JWK,
 * htm/htu match, fresh iat, optional server nonce, ath binding and jti replay protection.
 */
@Injectable()
export class DpopService {
  constructor(
    private readonly config: AppConfigService,
    private readonly nonces: DpopNonceService,
    private readonly replay: DpopReplayRepository,
  ) {}

  get supportedAlgs(): readonly string[] {
    return DPOP_SUPPORTED_ALGS;
  }

  async verify(input: DpopVerifyInput): Promise<VerifiedDpopProof> {
    const proof = this.singleHeader(input.header);

    let header: ReturnType<typeof decodeProtectedHeader>;
    try {
      header = decodeProtectedHeader(proof);
    } catch {
      throw invalid('DPoP proof is not a well-formed JWT');
    }

    if (header.typ !== 'dpop+jwt') throw invalid('DPoP proof typ must be "dpop+jwt"');
    if (!header.alg || !(DPOP_SUPPORTED_ALGS as readonly string[]).includes(header.alg)) {
      throw invalid('DPoP proof alg is not supported');
    }
    const jwk = header.jwk as JWK | undefined;
    if (!jwk || typeof jwk !== 'object') throw invalid('DPoP proof header must contain a jwk');
    if (jwk.kty === 'oct' || PRIVATE_JWK_MEMBERS.some((m) => m in jwk)) {
      throw invalid('DPoP proof jwk must be a public asymmetric key');
    }

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(proof, EmbeddedJWK, {
        typ: 'dpop+jwt',
        algorithms: [...DPOP_SUPPORTED_ALGS],
      }));
    } catch (err) {
      if (err instanceof joseErrors.JOSEError) throw invalid('DPoP proof signature is invalid');
      throw err;
    }

    const { jti, htm, htu, iat, ath, nonce } = payload as JWTPayload & {
      htm?: unknown;
      htu?: unknown;
      ath?: unknown;
      nonce?: unknown;
    };

    if (typeof jti !== 'string' || jti.length < 8 || jti.length > 128) throw invalid('DPoP proof jti is invalid');
    if (htm !== input.method.toUpperCase()) throw invalid('DPoP proof htm does not match the request method');
    if (typeof htu !== 'string' || !this.htuMatches(htu, input.url)) {
      throw invalid('DPoP proof htu does not match the request URI');
    }

    const now = Math.floor(Date.now() / 1000);
    const maxAge = this.config.get('DPOP_PROOF_MAX_AGE_SECONDS');
    const skew = this.config.get('DPOP_CLOCK_SKEW_SECONDS');
    if (typeof iat !== 'number' || iat > now + skew || iat < now - maxAge - skew) {
      throw invalid('DPoP proof iat is outside the acceptable window');
    }

    if (input.accessToken !== undefined) {
      if (ath !== sha256Base64Url(input.accessToken)) {
        throw invalid('DPoP proof ath does not match the access token');
      }
    }

    if (this.nonces.required && !this.nonces.isValid(nonce)) {
      throw new DpopProofError('use_dpop_nonce', 'Authorization server requires a fresh DPoP nonce');
    }

    const jkt = await calculateJwkThumbprint(jwk, 'sha256');

    const expiresAt = new Date((iat + maxAge + skew) * 1000);
    if (!(await this.replay.markUsed(jkt, jti, expiresAt))) {
      throw invalid('DPoP proof has already been used');
    }

    return { jkt, jwk, jti, iat };
  }

  /** Value for the `DPoP-Nonce` response header, or undefined when nonces are disabled. */
  nextNonce(): string | undefined {
    return this.nonces.required ? this.nonces.issue() : undefined;
  }

  private singleHeader(raw: string | string[] | undefined): string {
    if (raw === undefined) throw invalid('Missing DPoP proof');
    const values = (Array.isArray(raw) ? raw : [raw]).flatMap((v) => v.split(','));
    if (values.length !== 1 || !values[0].trim()) throw invalid('Exactly one DPoP proof is required');
    return values[0].trim();
  }

  /** Compares the htu claim with the request URI, ignoring query and fragment (RFC 9449 4.3 step 9). */
  private htuMatches(htu: string, requestUrl: string): boolean {
    try {
      const claimed = new URL(htu);
      const expected = new URL(requestUrl, this.config.get('PUBLIC_API_ORIGIN'));
      return (
        claimed.protocol === expected.protocol &&
        claimed.host === expected.host &&
        claimed.pathname === expected.pathname
      );
    } catch {
      return false;
    }
  }
}

function invalid(message: string): DpopProofError {
  return new DpopProofError('invalid_dpop_proof', message);
}
