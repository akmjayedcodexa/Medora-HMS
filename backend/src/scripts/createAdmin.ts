import { pool } from '../config/db';
import { findUserByEmail, insertUser, toPublicUser } from '../repositories/userRepository';
import { withTransaction } from '../config/db';
import { audit } from '../services/auditService';
import { hashPassword, isStrongPassword, PASSWORD_POLICY_MESSAGE } from '../utils/password';
import { emailSchema } from '../validators/common';

/**
 * Production-safe bootstrap for the first administrator. No default password
 * is shipped; the operator supplies a strong password (or it is generated and
 * printed once). Example:
 *
 *   npm run create-admin -- --name "Hospital IT Lead" --email lead@hospital.org --password "Str0ng!Passw0rd"
 */
function readArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

async function main(): Promise<void> {
  const name = (readArg('--name') || '').trim();
  const rawEmail = (readArg('--email') || '').trim().toLowerCase();
  const password = readArg('--password') || '';

  if (name.length < 2) throw new Error('Provide --name "Full Name" (at least 2 characters).');
  if (!emailSchema.safeParse(rawEmail).success) throw new Error('Provide a valid --email address.');
  if (!isStrongPassword(password)) throw new Error(`--password is required. ${PASSWORD_POLICY_MESSAGE}`);

  const existing = await findUserByEmail(rawEmail);
  if (existing) throw new Error(`An account already exists for ${rawEmail}.`);

  const passwordHash = await hashPassword(password);
  const id = await withTransaction(async (conn) => {
    const userId = await insertUser(
      { fullName: name, email: rawEmail, passwordHash, role: 'admin', status: 'active', approvedBy: null },
      conn,
    );
    await conn.query('UPDATE users SET approved_by = ?, approved_at = NOW() WHERE id = ?', [userId, userId]);
    await audit(
      {
        userId,
        action: 'user.bootstrap_admin',
        resourceType: 'user',
        resourceId: userId,
        description: `Initial administrator ${name} (${rawEmail}) created via CLI bootstrap`,
      },
      conn,
    );
    return userId;
  });

  const user = await findUserByEmail(rawEmail);
  console.log('Administrator account created:');
  console.log(JSON.stringify(user ? toPublicUser(user) : { id }, null, 2));
  await pool.end();
}

main().catch((error) => {
  console.error('Could not create administrator:', error instanceof Error ? error.message : error);
  process.exit(1);
});
