import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/utils/jwt';
import { AppError } from '../../src/utils/AppError';
import { generateBusinessCode, generateTemporaryPassword, generateTokenId } from '../../src/utils/codes';
import { isStrongPassword } from '../../src/utils/password';

const subject = { id: 42, role: 'staff' as const, tokenVersion: 3 };

describe('JWT token utilities', () => {
  test('signs and verifies an access token with expected claims', () => {
    const signed = signAccessToken(subject, generateTokenId());
    const claims = verifyAccessToken(signed.token);
    expect(claims.sub).toBe('42');
    expect(claims.role).toBe('staff');
    expect(claims.type).toBe('access');
    expect(claims.tv).toBe(3);
    expect(claims.jti).toBe(signed.jti);
    expect(signed.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  test('refresh tokens cannot be used as access tokens and vice versa', () => {
    const access = signAccessToken(subject, generateTokenId());
    const refresh = signRefreshToken(subject, generateTokenId());
    expect(() => verifyAccessToken(refresh.token)).toThrow(AppError);
    expect(() => verifyRefreshToken(access.token)).toThrow(AppError);
    expect(verifyRefreshToken(refresh.token).type).toBe('refresh');
  });

  test('tampered tokens are rejected with 401 TOKEN_INVALID', () => {
    const signed = signAccessToken(subject, generateTokenId());
    const tampered = `${signed.token.slice(0, -3)}abc`;
    try {
      verifyAccessToken(tampered);
      throw new Error('Expected verification to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).statusCode).toBe(401);
      expect((error as AppError).code).toBe('TOKEN_INVALID');
    }
  });
});

describe('Generated identifiers', () => {
  test('business codes are unique, readable and within column limits', () => {
    const codes = new Set(Array.from({ length: 200 }, () => generateBusinessCode('PT', 4)));
    expect(codes.size).toBe(200);
    for (const code of codes) {
      expect(code).toMatch(/^PT-\d{8}-[0-9A-F]{8}$/);
      expect(code.length).toBeLessThanOrEqual(24);
    }
  });

  test('temporary passwords satisfy the strong password policy', () => {
    for (let i = 0; i < 25; i += 1) {
      const password = generateTemporaryPassword(14);
      expect(password).toHaveLength(14);
      expect(isStrongPassword(password)).toBe(true);
    }
  });
});
