import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // process.env (not env()) so `prisma generate` works without a .env (fresh clone, CI).
    // migrate/studio still need DATABASE_URL and will fail clearly if it's missing.
    url: process.env.DATABASE_URL ?? '',
  },
});
