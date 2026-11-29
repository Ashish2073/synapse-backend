import type { JWK } from 'jose';

/** Asymmetric algorithms accepted for DPoP proofs. `none` and HMAC are never accepted. */
export const DPOP_SUPPORTED_ALGS = ['ES256', 'ES384', 'ES512', 'EdDSA', 'Ed25519', 'RS256', 'PS256'] as const;

export interface DpopVerifyInput {
  /** Raw value of the `DPoP` request header(s). */
  header: string | string[] | undefined;
  /** HTTP method of the request. */
  method: string;
  /** Request path + query as received (e.g. `req.originalUrl`). */
  url: string;
  /** Access token the proof must be bound to via `ath` (resource requests only). */
  accessToken?: string;
}

export interface VerifiedDpopProof {
  /** RFC 7638 SHA-256 thumbprint of the proof's public key. */
  jkt: string;
  jwk: JWK;
  jti: string;
  iat: number;
}

export type DpopErrorCode = 'invalid_dpop_proof' | 'use_dpop_nonce';

export class DpopProofError extends Error {
  constructor(
    readonly code: DpopErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'DpopProofError';
  }
}
