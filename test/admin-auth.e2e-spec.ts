import 'reflect-metadata';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DpopClient } from './dpop-client.js';

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://synapse:local_dev_password@localhost:5433/synapse_backend_test?schema=public';
process.env.PUBLIC_API_ORIGIN = 'http://localhost:4000';
process.env.NODE_ENV = 'test';
process.env.DPOP_REQUIRE_NONCE = 'false';
process.env.ADMIN_MAX_FAILED_LOGINS = '3';
process.env.THROTTLE_ENABLED = 'false';

const ORIGIN = 'http://localhost:4000';
const P = '/api/v1/admin/auth';
const SUPER = { email: 'root@synapse.test', password: 'super-secret-password-1' };
const OPS = { email: 'ops@synapse.test', password: 'ops-secret-password-12' };

let app: INestApplication;
let http: ReturnType<typeof request>;

function cookieFrom(res: request.Response): string {
  const set = res.headers['set-cookie'] as unknown as string[] | undefined;
  const c = set?.find((v) => v.startsWith('synapse_admin_rt='));
  if (!c) throw new Error('no refresh cookie');
  return c.split(';')[0];
}

async function login(client: DpopClient, creds = SUPER) {
  const res = await http
    .post(`${P}/login`)
    .set('DPoP', await client.proof('POST', `${P}/login`))
    .send(creds);
  return res;
}

async function get(client: DpopClient, path: string, token: string) {
  return http
    .get(path)
    .set('Authorization', `DPoP ${token}`)
    .set('DPoP', await client.proof('GET', path, { accessToken: token }));
}

beforeAll(async () => {
  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/app.setup.js');
  const { PrismaService } = await import('../src/database/prisma.service.js');
  const { AdminsService } = await import('../src/modules/admin/admins/services/admins.service.js');

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  http = request(app.getHttpServer()) as unknown as ReturnType<typeof request>;

  const prisma = app.get(PrismaService);
  await prisma.$executeRawUnsafe('TRUNCATE admins, admin_audit_logs, dpop_proof_jtis CASCADE');
  const admins = app.get(AdminsService);
  await admins.create({ ...SUPER, fullName: 'Root', role: 'SUPER_ADMIN' });
  await admins.create({ ...OPS, fullName: 'Ops', role: 'ADMIN' });
});

afterAll(async () => {
  await app?.close();
});

describe('admin login', () => {
  it('rejects login without a DPoP proof', async () => {
    const res = await http.post(`${P}/login`).send(SUPER);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('invalid_dpop_proof');
  });

  it('rejects a proof whose htu points elsewhere', async () => {
    const c = await DpopClient.create(ORIGIN);
    const res = await http
      .post(`${P}/login`)
      .set('DPoP', await c.proof('POST', `${P}/login`, { htu: 'https://evil.example/api/v1/admin/auth/login' }))
      .send(SUPER);
    expect(res.status).toBe(400);
  });

  it('rejects a stale proof', async () => {
    const c = await DpopClient.create(ORIGIN);
    const res = await http
      .post(`${P}/login`)
      .set('DPoP', await c.proof('POST', `${P}/login`, { iat: Math.floor(Date.now() / 1000) - 3600 }))
      .send(SUPER);
    expect(res.status).toBe(400);
  });

  it('rejects wrong credentials with a generic error', async () => {
    const c = await DpopClient.create(ORIGIN);
    const res = await login(c, { email: SUPER.email, password: 'wrong-password-xx' });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('invalid_credentials');
    const unknown = await login(c, { email: 'nobody@synapse.test', password: 'whatever-pass' });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error).toBe('invalid_credentials');
  });

  it('issues a DPoP-bound access token and an httpOnly refresh cookie', async () => {
    const c = await DpopClient.create(ORIGIN);
    const res = await login(c);
    expect(res.status).toBe(200);
    expect(res.body.token_type).toBe('DPoP');
    expect(res.body.admin.email).toBe(SUPER.email);
    expect(res.body.admin.passwordHash).toBeUndefined();
    const raw = (res.headers['set-cookie'] as unknown as string[]).join(';');
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Strict/i);
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('protected admin routes', () => {
  it('accepts a matching DPoP proof and rejects everything else', async () => {
    const c = await DpopClient.create(ORIGIN);
    const token = (await login(c)).body.access_token as string;

    const ok = await get(c, `${P}/me`, token);
    expect(ok.status).toBe(200);
    expect(ok.body.email).toBe(SUPER.email);

    // Bearer downgrade
    const bearer = await http.get(`${P}/me`).set('Authorization', `Bearer ${token}`);
    expect(bearer.status).toBe(401);
    expect(bearer.headers['www-authenticate']).toMatch(/^DPoP /);

    // No proof
    const noProof = await http.get(`${P}/me`).set('Authorization', `DPoP ${token}`);
    expect(noProof.status).toBe(401);
    expect(noProof.body.error).toBe('invalid_dpop_proof');

    // Stolen token used with an attacker's key
    const attacker = await DpopClient.create(ORIGIN);
    const stolen = await get(attacker, `${P}/me`, token);
    expect(stolen.status).toBe(401);

    // Proof without ath
    const noAth = await http
      .get(`${P}/me`)
      .set('Authorization', `DPoP ${token}`)
      .set('DPoP', await c.proof('GET', `${P}/me`));
    expect(noAth.status).toBe(401);

    // Proof for another method
    const wrongMethod = await http
      .get(`${P}/me`)
      .set('Authorization', `DPoP ${token}`)
      .set('DPoP', await c.proof('POST', `${P}/me`, { accessToken: token }));
    expect(wrongMethod.status).toBe(401);
  });

  it('rejects a replayed proof', async () => {
    const c = await DpopClient.create(ORIGIN);
    const token = (await login(c)).body.access_token as string;
    const proof = await c.proof('GET', `${P}/me`, { accessToken: token });
    const first = await http.get(`${P}/me`).set('Authorization', `DPoP ${token}`).set('DPoP', proof);
    const replay = await http.get(`${P}/me`).set('Authorization', `DPoP ${token}`).set('DPoP', proof);
    expect(first.status).toBe(200);
    expect(replay.status).toBe(401);
    expect(replay.body.error_description).toMatch(/already been used/);
  });

  it('enforces roles', async () => {
    const ops = await DpopClient.create(ORIGIN);
    const opsToken = (await login(ops, OPS)).body.access_token as string;
    const path = '/api/v1/admin/admins';
    const listed = await get(ops, path, opsToken);
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(2);

    const forbidden = await http
      .post(path)
      .set('Authorization', `DPoP ${opsToken}`)
      .set('DPoP', await ops.proof('POST', path, { accessToken: opsToken }))
      .send({ email: 'x@synapse.test', fullName: 'X', password: 'xxxxxxxxxxxxxxx', role: 'SUPPORT' });
    expect(forbidden.status).toBe(403);

    const root = await DpopClient.create(ORIGIN);
    const rootToken = (await login(root)).body.access_token as string;
    const created = await http
      .post(path)
      .set('Authorization', `DPoP ${rootToken}`)
      .set('DPoP', await root.proof('POST', path, { accessToken: rootToken }))
      .send({ email: 'Support@Synapse.test', fullName: 'Support', password: 'support-password-1', role: 'SUPPORT' });
    expect(created.status).toBe(201);
    expect(created.body.email).toBe('support@synapse.test');
  });
});

describe('refresh token rotation', () => {
  it('rotates with the same key, and kills the session when an old token is replayed', async () => {
    const c = await DpopClient.create(ORIGIN);
    const loginRes = await login(c);
    const cookie1 = cookieFrom(loginRes);

    const r1 = await http.post(`${P}/refresh`).set('Cookie', cookie1).set('DPoP', await c.proof('POST', `${P}/refresh`));
    expect(r1.status).toBe(200);
    const cookie2 = cookieFrom(r1);
    expect(cookie2).not.toBe(cookie1);
    expect((await get(c, `${P}/me`, r1.body.access_token)).status).toBe(200);

    // Replay of the consumed token => whole session revoked
    const replay = await http.post(`${P}/refresh`).set('Cookie', cookie1).set('DPoP', await c.proof('POST', `${P}/refresh`));
    expect(replay.status).toBe(401);
    expect(replay.body.error).toBe('invalid_grant');

    expect((await get(c, `${P}/me`, r1.body.access_token)).status).toBe(401);
    const r2 = await http.post(`${P}/refresh`).set('Cookie', cookie2).set('DPoP', await c.proof('POST', `${P}/refresh`));
    expect(r2.status).toBe(401);
  });

  it('refuses a stolen refresh cookie presented with another key', async () => {
    const c = await DpopClient.create(ORIGIN);
    const cookie = cookieFrom(await login(c));
    const attacker = await DpopClient.create(ORIGIN);
    const res = await http
      .post(`${P}/refresh`)
      .set('Cookie', cookie)
      .set('DPoP', await attacker.proof('POST', `${P}/refresh`));
    expect(res.status).toBe(401);
    // legitimate client is unaffected
    const ok = await http.post(`${P}/refresh`).set('Cookie', cookie).set('DPoP', await c.proof('POST', `${P}/refresh`));
    expect(ok.status).toBe(200);
  });
});

describe('sessions and logout', () => {
  it('lists and revokes sessions, and logout invalidates the access token immediately', async () => {
    const a = await DpopClient.create(ORIGIN);
    const b = await DpopClient.create(ORIGIN);
    const tokenA = (await login(a, OPS)).body.access_token as string;
    const loginB = await login(b, OPS);
    const tokenB = loginB.body.access_token as string;

    const list = await get(a, `${P}/sessions`, tokenA);
    expect(list.status).toBe(200);
    expect(list.body.some((s: { id: string }) => s.id === loginB.body.session_id)).toBe(true);

    const path = `${P}/sessions/${loginB.body.session_id}`;
    const del = await http
      .delete(path)
      .set('Authorization', `DPoP ${tokenA}`)
      .set('DPoP', await a.proof('DELETE', path, { accessToken: tokenA }));
    expect(del.status).toBe(204);
    expect((await get(b, `${P}/me`, tokenB)).status).toBe(401);

    const out = await http
      .post(`${P}/logout`)
      .set('Authorization', `DPoP ${tokenA}`)
      .set('DPoP', await a.proof('POST', `${P}/logout`, { accessToken: tokenA }));
    expect(out.status).toBe(204);
    expect((await get(a, `${P}/me`, tokenA)).status).toBe(401);
  });
});

describe('brute force protection', () => {
  it('locks the account after repeated failures', async () => {
    const c = await DpopClient.create(ORIGIN);
    for (let i = 0; i < 3; i++) {
      expect((await login(c, { email: 'support@synapse.test', password: 'nope-nope-nope' })).status).toBe(401);
    }
    const locked = await login(c, { email: 'support@synapse.test', password: 'support-password-1' });
    expect(locked.status).toBe(401);
  });
});
