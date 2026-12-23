import fs from 'fs';
import { Response } from 'express';
import { AppError } from './AppError';
import { resolveProfilePhotoFile, type ProfilePhotoKind } from './profilePhoto';

/**
 * Stream a stored profile photo after access control has passed. Responses are
 * deliberately un-cacheable so protected image bytes are never reused by the
 * browser or a proxy after sign-out, role change or care-access revocation.
 */
export function sendStoredProfilePhoto(res: Response, kind: ProfilePhotoKind, photoPath: string | null | undefined): void {
  const file = resolveProfilePhotoFile(kind, photoPath);
  if (!file || !fs.existsSync(file.absolutePath)) {
    throw AppError.notFound('Profile photo');
  }
  res.setHeader('Cache-Control', 'private, no-store, max-age=0, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.setHeader('Vary', 'Authorization');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(file.mimeType);
  res.sendFile(file.absolutePath);
}
