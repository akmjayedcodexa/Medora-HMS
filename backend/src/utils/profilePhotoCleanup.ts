import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, pool, queryRows } from '../config/db';
import { deleteManagedProfilePhoto, isManagedProfilePhotoPath, type ProfilePhotoKind } from './profilePhoto';

const PHOTO_TABLES: Record<ProfilePhotoKind, string> = {
  doctor: 'doctors',
  patient: 'patients',
  user: 'users',
};

function logPhotoIssue(action: string, kind: ProfilePhotoKind, context: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error ?? 'unknown error');
  // Never log patient names, record contents, full upload paths or credentials.
  console.warn(`[profile-photo] ${action} (${kind}, ${context}): ${message.slice(0, 160)}`);
}

/**
 * Delete a replaced/removed managed upload only when the database confirms no
 * record still references it. Throws when reference status cannot be verified
 * so callers preserve the file rather than deleting it blindly.
 */
export async function deleteManagedProfilePhotoIfUnreferenced(
  kind: ProfilePhotoKind,
  photoPath: string | null | undefined,
  db: DbConnection = pool,
): Promise<void> {
  if (!isManagedProfilePhotoPath(kind, photoPath) || !photoPath) return;
  // Table names come only from the fixed map above, never from user input.
  const table = PHOTO_TABLES[kind];
  const rows = await queryRows<RowDataPacket>(db, `SELECT 1 FROM ${table} WHERE photo_path = ? LIMIT 1`, [photoPath]);
  if (rows.length > 0) return;
  await deleteManagedProfilePhoto(kind, photoPath);
}

/**
 * Non-fatal post-commit cleanup for an old photo. The database change has
 * already committed, so cleanup errors must never fail the request or cause
 * callers to discard the newly committed photo. If reference checking or file
 * deletion fails, the old file is intentionally left in place.
 */
export async function cleanupObsoleteProfilePhoto(
  kind: ProfilePhotoKind,
  photoPath: string | null | undefined,
  context = 'profile update',
  db: DbConnection = pool,
): Promise<void> {
  if (!isManagedProfilePhotoPath(kind, photoPath) || !photoPath) return;
  try {
    await deleteManagedProfilePhotoIfUnreferenced(kind, photoPath, db);
  } catch (error) {
    logPhotoIssue('Post-commit cleanup skipped; old file preserved', kind, context, error);
  }
}

/**
 * Best-effort cleanup for a newly saved file whose database transaction did
 * not commit. Never throws; logs a safe identifier-only warning on failure.
 */
export async function discardUncommittedProfilePhoto(
  kind: ProfilePhotoKind,
  photoPath: string | null | undefined,
  context = 'rolled-back transaction',
): Promise<void> {
  if (!isManagedProfilePhotoPath(kind, photoPath) || !photoPath) return;
  try {
    await deleteManagedProfilePhoto(kind, photoPath);
  } catch (error) {
    logPhotoIssue('Failed to discard uncommitted file', kind, context, error);
  }
}
