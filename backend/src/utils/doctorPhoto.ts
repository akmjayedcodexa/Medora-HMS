import {
  MAX_PROFILE_PHOTO_BYTES,
  deleteManagedProfilePhoto,
  detectProfilePhotoType,
  isManagedProfilePhotoPath,
  saveProfilePhoto,
  validateProfilePhoto,
  type ProfilePhotoType,
  type UploadedPhotoFile,
} from './profilePhoto';

export const MAX_DOCTOR_PHOTO_BYTES = MAX_PROFILE_PHOTO_BYTES;
export type DoctorPhotoType = ProfilePhotoType;
export type { UploadedPhotoFile };

export function detectDoctorPhotoType(buffer: Buffer): DoctorPhotoType | null {
  return detectProfilePhotoType(buffer);
}

export async function validateDoctorPhoto(file: UploadedPhotoFile): Promise<DoctorPhotoType> {
  return validateProfilePhoto(file, 'Doctor photo');
}

/** Validate and save an uploaded doctor photo under a unique, server-generated filename. */
export async function saveDoctorPhoto(file: UploadedPhotoFile): Promise<string> {
  return saveProfilePhoto('doctor', file);
}

/** True only for uploads created by saveDoctorPhoto (seeded demo files are preserved). */
export function isManagedDoctorPhotoPath(photoPath: string | null | undefined): boolean {
  return isManagedProfilePhotoPath('doctor', photoPath);
}

/** Remove a previously uploaded doctor photo from disk (best-effort, safe path-checked). */
export async function deleteManagedDoctorPhoto(photoPath: string | null | undefined): Promise<void> {
  return deleteManagedProfilePhoto('doctor', photoPath);
}
