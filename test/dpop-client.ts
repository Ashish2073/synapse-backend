import { createHash, randomUUID } from 'node:crypto';
import { exportJWK, generateKeyPair, SignJWT, type CryptoKey, type JWK } from 'jose';

/** Minimal DPoP client used by the e2e tests (mirrors what the admin frontend must do). */
export class DpopClient {
  private constructor(
    private readonly privateKey: CryptoKey,
    readonly publicJwk: JWK,
    private readonly origin: string,
  ) {}

  static async create(origin: string): Promise<DpopClient> {
    const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
    return new DpopClient(privateKey, await exportJWK(publicKey), origin);
  }

  proof(
    method: string,
    path: string,
    opts: { accessToken?: string; nonce?: string; iat?: number; htu?: string; jti?: string } = {},
  ): Promise<string> {
    const claims: Record<string, unknown> = {
      htm: method.toUpperCase(),
      htu: opts.htu ?? `${this.origin}${path.split('?')[0]}`,
    };
    if (opts.accessToken) claims.ath = createHash('sha256').update(opts.accessToken).digest('base64url');
    if (opts.nonce) claims.nonce = opts.nonce;
    return new SignJWT(claims)
      .setProtectedHeader({ alg: 'ES256', typ: 'dpop+jwt', jwk: this.publicJwk })
      .setJti(opts.jti ?? randomUUID())
      .setIssuedAt(opts.iat ?? Math.floor(Date.now() / 1000))
      .sign(this.privateKey);
  }
}
