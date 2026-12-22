import fs from 'fs';
import { Response } from 'express';
import { AppError } from './AppError';
import { resolveProfilePhotoFile, type ProfilePhotoKind } from './profilePhoto';

/** Stream a stored profile photo with private caching after access control has passed. */
export function sendStoredProfilePhoto(res: Response, kind: ProfilePhotoKind, photoPath: string | null | undefined): void {
  const file = resolveProfilePhotoFile(kind, photoPath);
  if (!file || !fs.existsSync(file.absolutePath)) {
    throw AppError.notFound('Profile photo');
  }
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.type(file.mimeType);
  res.sendFile(file.absolutePath);
}
