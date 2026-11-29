/**
 * Bootstraps an admin account (there is deliberately no public sign-up).
 *
 *   ADMIN_PASSWORD='…' npm run admin:create -- --email ops@synapse.dev --name "Ops Lead" --role SUPER_ADMIN
 *
 * If ADMIN_PASSWORD is not set the password is prompted for interactively.
 */
import 'reflect-metadata';

import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

import { AppConfigModule } from '../config/app-config.module.js';
import { PrismaModule } from '../database/prisma.module.js';
import { AdminsModule } from '../modules/admin/admins/admins.module.js';
import { CreateAdminDto } from '../modules/admin/admins/dto/create-admin.dto.js';
import { AdminsService } from '../modules/admin/admins/services/admins.service.js';

@Module({ imports: [AppConfigModule, PrismaModule, AdminsModule] })
class CliModule {}

async function promptPassword(): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const out = rl as unknown as { _writeToOutput: (s: string) => void };
  const write = out._writeToOutput.bind(rl);
  let muted = false;
  out._writeToOutput = (s: string) => (muted ? write('') : write(s));
  const pending = rl.question('Password: ');
  muted = true;
  const pw = await pending;
  rl.close();
  process.stdout.write('\n');
  return pw;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      email: { type: 'string' },
      name: { type: 'string' },
      role: { type: 'string', default: 'SUPER_ADMIN' },
    },
  });

  const dto = plainToInstance(CreateAdminDto, {
    email: values.email,
    fullName: values.name,
    role: values.role,
    password: process.env.ADMIN_PASSWORD ?? (await promptPassword()),
  });
  const errors = await validate(dto);
  if (errors.length > 0) {
    for (const e of errors) console.error(`  - ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`);
    throw new Error('Invalid input. Usage: npm run admin:create -- --email <email> --name <name> [--role SUPER_ADMIN|ADMIN|SUPPORT]');
  }

  const app = await NestFactory.createApplicationContext(CliModule, { logger: ['error', 'warn'] });
  try {
    const admin = await app.get(AdminsService).create(dto);
    console.log(`Created ${admin.role} ${admin.email} (${admin.id})`);
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
