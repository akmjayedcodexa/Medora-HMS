import { closePool } from '../config/db';
import { env } from '../config/env';
import { findUserByDoctorId, findUserByEmail } from '../repositories/userRepository';
import * as doctorRepo from '../repositories/doctorRepository';
import { createUser } from '../services/userService';
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from '../utils/password';

/**
 * Explicit, development-only helper that adds the documented Doctor demo
 * login (linked to seeded doctor DOC-1001) to an existing database. Ordinary
 * migrations never create demo credentials. This command refuses to run in
 * production unless ALLOW_DEMO_SEED=true is explicitly set, never changes an
 * existing account or password, and never creates a duplicate link/account.
 *
 * Usage: npm run seed-demo-doctor -- [--doctor-code DOC-1001] [--email aisha.rahman@medora.health]
 */
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index !== -1) return process.argv[index + 1];
  const prefix = `--${name}=`;
  const inline = process.argv.find((value) => value.startsWith(prefix));
  return inline ? inline.slice(prefix.length) : undefined;
}

/**
 * Explicit development-only guard: production requires an intentional opt-in.
 */
export function demoSeedGuard(
  nodeEnv: string,
  allowDemoSeed: string | undefined,
): { allowed: boolean; message?: string } {
  if (nodeEnv === 'production' && allowDemoSeed !== 'true') {
    return {
      allowed: false,
      message:
        'Refusing to create the development Doctor demo account while NODE_ENV=production.\n' +
        'Set ALLOW_DEMO_SEED=true only for an intentional non-public staging environment.',
    };
  }
  return { allowed: true };
}

async function main(): Promise<void> {
  // Hard production guard: demonstration credentials are never created by this
  // CLI in production, regardless of staging compatibility flags.
  if (env.isProduction) {
    console.error('Refusing to create a demonstration Doctor account while NODE_ENV=production.');
    process.exitCode = 1;
    return;
  }
  const guard = demoSeedGuard(env.nodeEnv, process.env.ALLOW_DEMO_SEED);
  if (!guard.allowed) {
    console.error(guard.message);
    process.exitCode = 1;
    return;
  }

  const doctorCode = (arg('doctor-code') ?? 'DOC-1001').trim().toUpperCase();
  const doctors = await doctorRepo.listDoctors({ search: doctorCode, includeArchived: false, limit: 5, offset: 0 });
  const doctor = doctors.rows.find((row) => row.doctorCode.toUpperCase() === doctorCode) ?? null;
  if (!doctor) {
    console.error(`Seeded clinical doctor ${doctorCode} was not found. Nothing was changed.`);
    process.exitCode = 1;
    return;
  }
  if (doctor.isArchived) {
    console.error(`Dr. ${doctor.fullName} (${doctor.doctorCode}) is archived. Nothing was changed.`);
    process.exitCode = 1;
    return;
  }

  const email = (arg('email') ?? doctor.email ?? 'aisha.rahman@medora.health').trim().toLowerCase();
  const existingLink = await findUserByDoctorId(doctor.id);
  if (existingLink) {
    console.log(`Dr. ${doctor.fullName} (${doctor.doctorCode}) already has a linked account (${existingLink.email}). Nothing was changed.`);
    return;
  }
  const existingEmail = await findUserByEmail(email);
  if (existingEmail) {
    console.error(`The email ${email} is already used by account #${existingEmail.id}. Nothing was changed.`);
    process.exitCode = 1;
    return;
  }

  // Fixed documented development-only credential so the local login helper matches.
  const password = process.env.DEMO_DOCTOR_PASSWORD || 'Doctor@12345';
  if (!isStrongPassword(password)) {
    console.error(`Demo password does not meet policy: ${PASSWORD_POLICY_MESSAGE}`);
    process.exitCode = 1;
    return;
  }

  const result = await createUser(
    { fullName: doctor.fullName, email, role: 'doctor', doctorId: doctor.id, password },
    { userId: null, ipAddress: null },
  );
  console.log(`Created development Doctor demo account for ${result.user.fullName} (${result.user.email}) linked to ${doctor.doctorCode}.`);
  if (!process.env.DEMO_DOCTOR_PASSWORD) {
    console.log('Demo password: Doctor@12345 (development-only; never use in production)');
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  main()
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool();
    });
}
