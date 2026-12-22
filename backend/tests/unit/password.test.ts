import { hashPassword, isStrongPassword, verifyPassword, PASSWORD_POLICY_MESSAGE } from '../../src/utils/password';
import { passwordSchema, emailSchema, phoneSchema, moneySchema } from '../../src/validators/common';

describe('Password hashing and policy', () => {
  test('hashes a password with bcrypt and verifies it', async () => {
    const hash = await hashPassword('Care@2026!');
    expect(hash).not.toBe('Care@2026!');
    expect(hash).toMatch(/^\$2[aby]\$/);
    await expect(verifyPassword('Care@2026!', hash)).resolves.toBe(true);
    await expect(verifyPassword('Wrong@2026!', hash)).resolves.toBe(false);
  });

  test('produces a different salt for the same plaintext', async () => {
    const [first, second] = await Promise.all([hashPassword('Care@2026!'), hashPassword('Care@2026!')]);
    expect(first).not.toBe(second);
  });

  test('accepts a strong password and rejects weak variants', () => {
    expect(isStrongPassword('Medora#2026')).toBe(true);
    expect(isStrongPassword('Sh0rt!A')).toBe(false); // too short (7 characters)
    expect(isStrongPassword('alllowercase1!')).toBe(false); // no uppercase
    expect(isStrongPassword('ALLUPPERCASE1!')).toBe(false); // no lowercase
    expect(isStrongPassword('NoDigitsHere!')).toBe(false); // no number
    expect(isStrongPassword('NoSpecial123')).toBe(false); // no special
    expect(isStrongPassword('A1!'.repeat(30))).toBe(false); // > 72 chars
  });

  test('rejects passwords longer than 72 bytes even when the character count fits', () => {
    const multiByte = `Aa1!${'😀'.repeat(20)}`; // 44 UTF-16 units, 84 UTF-8 bytes
    expect(multiByte.length).toBeLessThanOrEqual(72);
    expect(isStrongPassword(multiByte)).toBe(false);
    expect(passwordSchema.safeParse(multiByte).success).toBe(false);
  });

  test('passwordSchema reports the shared policy message', () => {
    const result = passwordSchema.safeParse('weak');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe(PASSWORD_POLICY_MESSAGE);
  });

  test('shared email and phone validators normalise and validate input', () => {
    expect(emailSchema.parse('  Doctor@Example.COM ')).toBe('doctor@example.com');
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
    expect(phoneSchema.safeParse('+86 138 0000 0101').success).toBe(true);
    expect(phoneSchema.safeParse('abc').success).toBe(false);
  });
});

describe('Money schema validation', () => {
  test('normalises valid money strings to two decimals', () => {
    expect(moneySchema.parse('120')).toBe('120.00');
    expect(moneySchema.parse('0.5')).toBe('0.50');
    expect(moneySchema.parse(15.25)).toBe('15.25');
  });

  test('rejects negative amounts and more than two decimal places', () => {
    expect(moneySchema.safeParse('-1.00').success).toBe(false);
    expect(moneySchema.safeParse('10.999').success).toBe(false);
    expect(moneySchema.safeParse('abc').success).toBe(false);
  });
});
