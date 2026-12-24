import fs from 'fs';
import readline from 'readline';
import { closePool, withTransaction } from '../config/db';
import { findUserByEmail, insertUser, toPublicUser } from '../repositories/userRepository';
import { audit } from '../services/auditService';
import { hashPassword, isStrongPassword, PASSWORD_POLICY_MESSAGE } from '../utils/password';
import { emailSchema } from '../validators/common';
import { AppError } from '../utils/AppError';

export interface ValidatedAdminInput {
  fullName: string;
  email: string;
  password: string;
}

/** Pure validation shared by interactive and automated CLI provisioning paths. */
export function validateAdminInput(fullName: string, email: string, password: string, confirmPassword: string): ValidatedAdminInput {
  const name = fullName.trim();
  if (name.length < 2 || name.length > 120) throw new Error('Full name must be 2–120 characters.');
  const emailResult = emailSchema.safeParse(email);
  if (!emailResult.success) throw new Error('Provide a valid email address.');
  if (!password) throw new Error('A password is required.');
  if (!isStrongPassword(password)) throw new Error(PASSWORD_POLICY_MESSAGE);
  if (password !== confirmPassword) throw new Error('Password confirmation does not match.');
  return { fullName: name, email: emailResult.data, password };
}

/** Create an active administrator with a self-approved bootstrap audit trail. */
export async function provisionAdmin(input: ValidatedAdminInput): Promise<ReturnType<typeof toPublicUser>> {
  const existing = await findUserByEmail(input.email);
  if (existing) throw new Error(`An account already exists for ${input.email}.`);
  const passwordHash = await hashPassword(input.password);
  const id = await withTransaction(async (conn) => {
    const userId = await insertUser(
      {
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        role: 'admin',
        status: 'active',
        approvedBy: null,
        mustChangePassword: false,
      },
      conn,
    );
    await conn.query('UPDATE users SET approved_by = ?, approved_at = NOW() WHERE id = ?', [userId, userId]);
    await audit(
      {
        userId,
        action: 'user.bootstrap_admin',
        resourceType: 'user',
        resourceId: userId,
        description: `Initial administrator ${input.fullName} (${input.email}) created via secure CLI bootstrap`,
      },
      conn,
    );
    return userId;
  });
  const user = await findUserByEmail(input.email);
  if (!user) throw AppError.notFound('User');
  return toPublicUser(user);
}

function argValue(name: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === `--${name}`) return args[i + 1];
    if (arg.startsWith(`--${name}=`)) return arg.slice(name.length + 3);
  }
  return undefined;
}

function assertNoPasswordArg(): void {
  if (process.argv.slice(2).some((arg) => arg === '--password' || arg.startsWith('--password='))) {
    throw new Error('Passing passwords on the command line is not supported. Use the hidden interactive prompt or ADMIN_PASSWORD_FILE.');
  }
}

function readProtectedPasswordFile(filePath: string): string {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('ADMIN_PASSWORD_FILE must point to a regular file.');
  if (process.platform !== 'win32' && (stat.mode & 0o077) !== 0) {
    throw new Error('ADMIN_PASSWORD_FILE must not be accessible by group or other users (chmod 600).');
  }
  return fs.readFileSync(filePath, 'utf8').replace(/\r?\n$/, '');
}

function createLineReader(): { nextLine: () => Promise<string>; close: () => void } {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return {
    nextLine: () =>
      new Promise<string>((resolve, reject) => {
        rl.question('', (answer) => resolve(answer));
        rl.once('SIGINT', () => {
          rl.close();
          reject(new Error('Cancelled.'));
        });
      }),
    close: () => rl.close(),
  };
}

/** Read a secret without echoing it; falls back to a single stdin line when piped. */
async function readHiddenSecret(promptText: string): Promise<string> {
  if (!process.stdin.isTTY) {
    const line = await new Promise<string>((resolve, reject) => {
      let buffer = '';
      const onData = (chunk: Buffer) => {
        buffer += chunk.toString('utf8');
        const index = buffer.indexOf('\n');
        if (index === -1) return;
        cleanup();
        resolve(buffer.slice(0, index).replace(/\r$/, ''));
      };
      const onEnd = () => {
        cleanup();
        resolve(buffer.replace(/\r?\n$/, ''));
      };
      const cleanup = () => {
        process.stdin.off('data', onData);
        process.stdin.off('end', onEnd);
        process.stdin.pause();
      };
      process.stdin.on('data', onData);
      process.stdin.on('end', onEnd);
      process.stdin.resume();
    });
    return line;
  }
  process.stdout.write(promptText);
  return new Promise<string>((resolve, reject) => {
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const cleanup = () => {
      stdin.off('data', onData);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      process.stdout.write('\n');
    };
    const onData = (char: string) => {
      if (char === '\u0003') {
        cleanup();
        reject(new Error('Cancelled.'));
        return;
      }
      if (char === '\r' || char === '\n') {
        cleanup();
        resolve(value);
        return;
      }
      if (char === '\u007f' || char === '\b') {
        value = value.slice(0, -1);
        return;
      }
      if (char >= ' ') value += char;
    };
    stdin.on('data', onData);
  });
}

async function promptInteractive(): Promise<{ fullName: string; email: string; password: string; confirmPassword: string }> {
  let fullName = (argValue('name') ?? '').trim();
  let email = (argValue('email') ?? '').trim();
  if (process.stdin.isTTY) {
    const reader = createLineReader();
    try {
      while (!fullName) {
        process.stdout.write('Administrator full name: ');
        fullName = (await reader.nextLine()).trim();
      }
      while (!email) {
        process.stdout.write('Administrator email: ');
        email = (await reader.nextLine()).trim();
      }
    } finally {
      reader.close();
    }
  } else {
    // Buffered piped input: one value per line (name, email, password, confirmation).
    const lines: string[] = [];
    for await (const line of readline.createInterface({ input: process.stdin })) lines.push(line);
    if (!fullName) fullName = (lines.shift() ?? '').trim();
    if (!email) email = (lines.shift() ?? '').trim();
    const password = lines.shift() ?? '';
    const confirmPassword = lines.shift() ?? '';
    return { fullName, email, password, confirmPassword };
  }

  const passwordFile = process.env.ADMIN_PASSWORD_FILE;
  if (passwordFile) {
    const password = readProtectedPasswordFile(passwordFile);
    return { fullName, email, password, confirmPassword: password };
  }
  const password = await readHiddenSecret('Administrator password: ');
  const confirmPassword = await readHiddenSecret('Confirm administrator password: ');
  return { fullName, email, password, confirmPassword };
}

async function main(): Promise<void> {
  assertNoPasswordArg();
  const passwordFile = process.env.ADMIN_PASSWORD_FILE;
  let raw: { fullName: string; email: string; password: string; confirmPassword: string };
  if (passwordFile) {
    // Name/email may come from flags; prompt only for missing values.
    let fullName = (argValue('name') ?? '').trim();
    let email = (argValue('email') ?? '').trim();
    if (!fullName || !email) {
      if (process.stdin.isTTY) {
        const reader = createLineReader();
        try {
          while (!fullName) {
            process.stdout.write('Administrator full name: ');
            fullName = (await reader.nextLine()).trim();
          }
          while (!email) {
            process.stdout.write('Administrator email: ');
            email = (await reader.nextLine()).trim();
          }
        } finally {
          reader.close();
        }
      } else {
        const lines: string[] = [];
        for await (const line of readline.createInterface({ input: process.stdin })) lines.push(line);
        if (!fullName) fullName = (lines.shift() ?? '').trim();
        if (!email) email = (lines.shift() ?? '').trim();
      }
    }
    const password = readProtectedPasswordFile(passwordFile);
    raw = { fullName, email, password, confirmPassword: password };
  } else {
    raw = await promptInteractive();
  }

  const input = validateAdminInput(raw.fullName, raw.email, raw.password, raw.confirmPassword);
  const existing = await findUserByEmail(input.email);
  if (existing) throw new Error(`An account already exists for ${input.email}.`);
  const user = await provisionAdmin(input);
  console.log('Administrator account created:');
  console.log(JSON.stringify(user, null, 2));
  if (process.env.NODE_ENV === 'production') {
    console.log('Next step: sign in and complete the mandatory MFA enrollment using an authenticator app.');
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  main()
    .catch((error) => {
      console.error('Could not create administrator:', error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closePool().catch(() => undefined);
    });
}
