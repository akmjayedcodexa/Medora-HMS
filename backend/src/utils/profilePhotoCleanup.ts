import { RowDataPacket } from 'mysql2/promise';
import { DbConnection, pool, queryRows } from '../config/db';
import { deleteManagedProfilePhoto, isManagedProfilePhotoPath, type ProfilePhotoKind } from './profilePhoto';

const PHOTO_TABLES: Record<ProfilePhotoKind, string> = {
  doctor: 'doctors',
  patient: 'patients',
  user: 'users',
};

/**
 * Delete a replaced/removed managed upload only when no record still
 * references it. Called after the database transaction commits.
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
