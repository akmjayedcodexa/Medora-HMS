import { closePool } from '../config/db';
import { findUserByDoctorId, findUserByEmail } from '../repositories/userRepository';
import * as doctorRepo from '../repositories/doctorRepository';
import { createUser } from '../services/userService';
import { generateTemporaryPassword } from '../utils/codes';
import { isStrongPassword, PASSWORD_POLICY_MESSAGE } from '../utils/password';

/**
 * Explicit, repeatable helper that links ONE existing clinical doctor record to
 * a new Doctor user account. Nothing is seeded automatically: an administrator
 * must run this command (or create the account in Staff & access). If the doctor
 * already has a linked account the command exits without creating a duplicate.
 * The password is generated once and printed to stdout (or read from
 * DOCTOR_ACCOUNT_PASSWORD), so no default credential lives in source control.
 *
 * Usage:
 *   npm run create-doctor-account -- --doctor-id 1
 *   npm run create-doctor-account -- --doctor-code DOC-1001 --email doctor@medora.health --password '...'
 */
function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const doctorIdRaw = arg('doctor-id');
  const doctorCode = arg('doctor-code');
  if (!doctorIdRaw && !doctorCode) {
    console.error('Usage: npm run create-doctor-account -- --doctor-id <id> | --doctor-code <code> [--email <email>] [--password <password>]');
    process.exit(1);
  }
  let doctor = null;
  if (doctorIdRaw) {
    const id = Number(doctorIdRaw);
    if (!Number.isInteger(id) || id <= 0) {
      console.error('--doctor-id must be a positive integer.');
      process.exit(1);
    }
    doctor = await doctorRepo.findDoctorById(id);
  } else if (doctorCode) {
    const rows = await doctorRepo.listDoctors({ search: doctorCode, includeArchived: false, limit: 1, offset: 0 });
    doctor = rows.rows.find((row) => row.doctorCode.toUpperCase() === doctorCode.toUpperCase()) ?? null;
  }
  if (!doctor) {
    console.error('Clinical doctor record not found.');
    process.exit(1);
  }
  if (doctor.isArchived) {
    console.error(`Dr. ${doctor.fullName} (${doctor.doctorCode}) is archived; restore the doctor before creating an account.`);
    process.exit(1);
  }
  const existingLink = await findUserByDoctorId(doctor.id);
  if (existingLink) {
    console.log(`Dr. ${doctor.fullName} (${doctor.doctorCode}) is already linked to account ${existingLink.email}. Nothing was created.`);
    return;
  }
  const email = (arg('email') ?? doctor.email ?? '').trim().toLowerCase();
  if (!email) {
    console.error('No email supplied and the doctor record has no email. Pass --email <email>.');
    process.exit(1);
  }
  const existingEmail = await findUserByEmail(email);
  if (existingEmail) {
    console.error(`The email ${email} is already used by account #${existingEmail.id}. Choose another --email.`);
    process.exit(1);
  }
  const password = arg('password') ?? process.env.DOCTOR_ACCOUNT_PASSWORD ?? generateTemporaryPassword(16);
  const generatedPassword = !arg('password') && !process.env.DOCTOR_ACCOUNT_PASSWORD;
  if (!isStrongPassword(password)) {
    console.error(`Password does not meet policy: ${PASSWORD_POLICY_MESSAGE}`);
    process.exit(1);
  }
  const result = await createUser(
    { fullName: doctor.fullName, email, role: 'doctor', doctorId: doctor.id, password },
    { userId: null, ipAddress: null },
    undefined,
    { mustChangePassword: generatedPassword },
  );
  console.log(`Created Doctor account for ${result.user.fullName} (${result.user.email}) linked to ${doctor.doctorCode} (${doctor.id}).`);
  if (!arg('password') && !process.env.DOCTOR_ACCOUNT_PASSWORD) {
    console.log(`One-time generated password (share securely; it will not be shown again): ${password}`);
  }
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closePool();
  });
