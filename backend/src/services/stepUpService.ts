import { DbConnection } from '../config/db';
import { UserRow } from '../repositories/userRepository';
import { AppError } from '../utils/AppError';
import { verifyPassword } from '../utils/password';
import { verifyMfaStepUpCode } from './mfaService';

/**
 * Re-verify the acting account's current password and, when MFA is enabled,
 * a fresh TOTP code inside the caller's transaction. Never relies on token iat
 * or token refresh activity.
 */
export async function verifySensitiveStepUp(
  user: UserRow,
  currentPassword: string | undefined,
  mfaCode: string | undefined,
  db: DbConnection,
  invalidPasswordCode: 'INVALID_CURRENT_PASSWORD' | 'INVALID_ADMIN_PASSWORD' = 'INVALID_CURRENT_PASSWORD',
): Promise<void> {
  if (!currentPassword) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Please correct the highlighted fields.', [
      { field: 'currentPassword', message: 'Enter your current password to confirm this action.' },
    ]);
  }
  const matches = await verifyPassword(currentPassword, user.passwordHash);
  if (!matches) {
    throw new AppError(
      400,
      invalidPasswordCode,
      invalidPasswordCode === 'INVALID_ADMIN_PASSWORD' ? 'Your administrator password is incorrect.' : 'Your current password is incorrect.',
    );
  }
  if (Boolean(user.mfaEnabled)) {
    await verifyMfaStepUpCode(user, mfaCode, db);
  }
}
