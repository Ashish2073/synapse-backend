import 'reflect-metadata';

import { createHash, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';

import type { AppConfigService } from '../../../config/app-config.service.js';
import { DpopNonceService } from './dpop-nonce.service.js';
import type { DpopReplayRepository } from './dpop-replay.repository.js';
import { DpopService } from './dpop.service.js';
import { DpopProofError } from './dpop.types.js';

const ORIGIN = 'https://api.synapse.test';

function makeService(requireNonce = false) {
  const env: Record<string, unknown> = {
    PUBLIC_API_ORIGIN: ORIGIN,
    DPOP_PROOF_MAX_AGE_SECONDS: 300,
    DPOP_CLOCK_SKEW_SECONDS: 30,
    DPOP_REQUIRE_NONCE: requireNonce,
    DPOP_NONCE_SECRET: 'x'.repeat(40),
    DPOP_NONCE_TTL_SECONDS: 300,
  };
  const config = { get: (k: string) => env[k] } as unknown as AppConfigService;
  const seen = new Set<string>();
  const replay = {
    markUsed: async (jkt: string, jti: string) => (seen.has(jkt + jti) ? false : (seen.add(jkt + jti), true)),
  } as unknown as DpopReplayRepository;
  const nonces = new DpopNonceService(config);
  return { service: new DpopService(config, nonces, replay), nonces };
}

async function proof(claims: Record<string, unknown> = {}, header: Record<string, unknown> = {}) {
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const jwk = await exportJWK(publicKey);
  return new SignJWT({ htm: 'GET', htu: `${ORIGIN}/api/v1/x`, ...claims })
    .setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk, ...header })
    .setJti(randomUUID())
    .setIssuedAt()
    .sign(privateKey);
}

const reject = (p: Promise<unknown>, code = 'invalid_dpop_proof') =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof DpopProofError && e.code === code);

describe('DpopService', () => {
  it('accepts a valid proof (query string ignored) and returns the jkt', async () => {
    const { service } = makeService();
    const res = await service.verify({ header: await proof(), method: 'GET', url: '/api/v1/x?page=2' });
    expect(res.jkt).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('rejects wrong typ, private keys, multiple proofs and htu mismatch', async () => {
    const { service } = makeService();
    await reject(service.verify({ header: await proof({}, { typ: 'JWT' }), method: 'GET', url: '/api/v1/x' }));
    await reject(service.verify({ header: await proof({}, { jwk: { kty: 'EC', crv: 'P-256', x: 'a', y: 'b', d: 'c' } }), method: 'GET', url: '/api/v1/x' }));
    const p = await proof();
    await reject(service.verify({ header: [p, p], method: 'GET', url: '/api/v1/x' }));
    await reject(service.verify({ header: await proof(), method: 'GET', url: '/api/v1/y' }));
  });

  it('checks ath against the access token', async () => {
    const { service } = makeService();
    const ath = createHash('sha256').update('token-a').digest('base64url');
    await expect(service.verify({ header: await proof({ ath }), method: 'GET', url: '/api/v1/x', accessToken: 'token-a' })).resolves.toBeTruthy();
    await reject(service.verify({ header: await proof({ ath }), method: 'GET', url: '/api/v1/x', accessToken: 'token-b' }));
  });

  it('requires a fresh server nonce when enabled', async () => {
    const { service, nonces } = makeService(true);
    await reject(service.verify({ header: await proof(), method: 'GET', url: '/api/v1/x' }), 'use_dpop_nonce');
    await reject(service.verify({ header: await proof({ nonce: 'forged' }), method: 'GET', url: '/api/v1/x' }), 'use_dpop_nonce');
    await expect(service.verify({ header: await proof({ nonce: nonces.issue() }), method: 'GET', url: '/api/v1/x' })).resolves.toBeTruthy();
    const old = nonces.issue(Date.now() - 3 * 300_000);
    await reject(service.verify({ header: await proof({ nonce: old }), method: 'GET', url: '/api/v1/x' }), 'use_dpop_nonce');
  });
});
