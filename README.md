# Synapse Backend

NestJS 12 API for the Synapse platform, with PostgreSQL 17 and Prisma 7.
This first slice is the **admin section**: password login with **DPoP-bound tokens** (RFC 9449),
rotating refresh tokens, session management, roles and an audit log.

## Quick start

```bash
cp .env.example .env              # then replace both secrets: openssl rand -hex 48
npm install
npm run db:up                     # Postgres 17 in docker on localhost:5433
npx prisma migrate deploy         # or: npm run prisma:migrate (dev)
npm run build
ADMIN_PASSWORD='a-long-password' npm run admin:create -- --email you@company.com --name "Your Name" --role SUPER_ADMIN
npm run start:dev                 # http://localhost:4000/api/v1
```

Tests: `npm test` (unit) and `npm run test:e2e` (needs the `synapse_backend_test` database; see `test/admin-auth.e2e-spec.ts`).

## Layout (module-based MVC)

```
src/
  main.ts, app.module.ts, app.setup.ts   bootstrap, global pipes/filters/CORS/helmet
  config/                                zod-validated env + typed AppConfigService
  database/                              PrismaService (global)
  common/                                AuthHttpException, exception filter, crypto helpers
  cli/create-admin.ts                    bootstrap the first admin (no public sign-up)
  modules/
    health/                              GET /health
    security/dpop/
      dpop.module.ts
      dpop.service.ts (+ .spec.ts)       DPoP proof verification
      dpop-nonce.service.ts              stateless server nonces
      dpop-replay.repository.ts          jti replay store
      dpop-http.util.ts                  RFC 9449 error responses (400 / 401 + WWW-Authenticate)
      dpop.types.ts
    admin/
      auth/
        admin-auth.module.ts
        admin-auth.controller.ts
        admin-auth.service.ts
        admin-token.service.ts           access JWTs (cnf.jkt bound)
        password.service.ts              argon2id
        admin-credentials.repository.ts
        admin-session.repository.ts
        admin-auth.guard.ts
        admin-roles.guard.ts
        admin-auth.types.ts
        decorators/  dto/  views/
      admins/
        admins.module.ts
        admins.controller.ts
        admins.service.ts
        admins.repository.ts
        dto/  views/
      audit/                             AdminAuditService (admin_audit_logs)
prisma/models/**                         Prisma models (multi-file schema)
docs/                                    platform ERD + DB design (ERD.md, schema.dbml, schema.sql)
```

Each feature module keeps its files flat: `<name>.module.ts`, `.controller.ts`, `.service.ts`,
`.repository.ts`, `.guard.ts`, `.types.ts`. Subfolders are only used for groups (`dto/`, `views/`, `decorators/`).
`AppModule` imports every feature module directly (no aggregator modules).

* **Model**: Prisma models + `*.repository.ts` (the only place that touches Prisma).
* **View**: `views/*.view.ts` presenters that decide what is serialized. Password hashes never leave the repository layer.
* **Controller**: `*.controller.ts`, thin. Calls a service and returns a view.

## Auth flow

```
Browser (admin UI)                                         API
 1. generate ES256 key pair (WebCrypto, non-extractable, keep in IndexedDB)
 2. POST /admin/auth/login  {email,password}
    DPoP: <proof htm=POST htu=…/login>            ──►  verify proof → jkt = thumbprint(jwk)
                                                         create session(dpopJkt = jkt)
    ◄── { access_token, token_type:"DPoP", expires_in }  access JWT has cnf.jkt = jkt
        Set-Cookie: synapse_admin_rt (HttpOnly, SameSite=Strict, Path=/api/v1/admin/auth)
 3. GET /admin/…   Authorization: DPoP <access_token>
                   DPoP: <proof htm,htu,ath=b64url(sha256(access_token))>
                                                   ──►  token valid? proof valid? proof jkt == cnf.jkt
                                                         == session.dpopJkt? session active?
 4. POST /admin/auth/refresh (cookie) + DPoP proof (same key)
                                                   ──►  single-use rotation; reuse ⇒ session revoked
```

| Method | Path (`/api/v1` prefix) | Auth | Notes |
|---|---|---|---|
| GET | `/admin/auth/dpop-nonce` | – | Returns `DPoP-Nonce` header when nonces are enabled |
| POST | `/admin/auth/login` | DPoP proof | 10/min/IP |
| POST | `/admin/auth/refresh` | cookie + DPoP proof | 30/min/IP, rotates the cookie |
| POST | `/admin/auth/logout` | DPoP token | revokes current session |
| POST | `/admin/auth/logout-all` | DPoP token | revokes every session |
| GET | `/admin/auth/me` | DPoP token | |
| GET | `/admin/auth/sessions` | DPoP token | active devices |
| DELETE | `/admin/auth/sessions/:id` | DPoP token | |
| POST | `/admin/auth/change-password` | DPoP token | revokes other sessions |
| GET | `/admin/admins` | SUPER_ADMIN, ADMIN | |
| POST | `/admin/admins` | SUPER_ADMIN | create admin |
| PATCH | `/admin/admins/:id/status` | SUPER_ADMIN | deactivating revokes their sessions |

### What the server enforces

* Proofs: one `DPoP` header, `typ=dpop+jwt`, asymmetric `alg` only, signature by the embedded **public** JWK,
  `htm`/`htu` match (query ignored, origin taken from `PUBLIC_API_ORIGIN`, never the Host header),
  `iat` within `DPOP_PROOF_MAX_AGE_SECONDS` ± skew, `ath` on resource requests, `jti` single use (`dpop_proof_jtis`).
* Optional server nonces (`DPOP_REQUIRE_NONCE=true`): stateless HMAC nonces. A missing or stale nonce gets
  `use_dpop_nonce` (400 on token endpoints, 401 + `WWW-Authenticate` on resources) with a fresh `DPoP-Nonce`, and the client retries once.
* `Bearer` use of a DPoP-bound token is rejected (downgrade protection).
* Refresh tokens are opaque, stored as SHA-256, single use, and bound to the session's key.
  A replayed token revokes the whole session. A token presented with a different key is refused.
* Every request checks the session in the DB, so logout and revocation take effect immediately.
* Argon2id passwords (rehash on login if the parameters change), dummy hash for unknown emails, generic errors,
  lockout after `ADMIN_MAX_FAILED_LOGINS`, audit log of every auth event.

### Frontend contract (for synapse-frontend `(admin)`)

* Create the key with `crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'}, false, ['sign'])`
  and store the `CryptoKeyPair` in IndexedDB. Use one key per browser profile, and keep it across reloads so refresh keeps working.
* Keep the access token in memory only. On a 401, call `/refresh` with `credentials: 'include'` and a fresh proof.
* Read `DPoP-Nonce` from every response (it is CORS-exposed) and put it in the next proof.
* `htu` must be the public API URL (e.g. `http://localhost:4000/api/v1/admin/auth/login`) without the query string.
