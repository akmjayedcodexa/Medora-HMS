import type { SxProps, Theme } from '@mui/material';
import { doctorName } from '../../utils/format';
import { ProfileAvatar } from './ProfileAvatar';

interface DoctorAvatarProps {
  fullName: string;
  photoPath?: string | null;
  /** Diameter in pixels at the default breakpoint. */
  size?: number;
  /** Adds a white ring and soft shadow, used for the large profile portrait. */
  ring?: boolean;
  alt?: string;
  sx?: SxProps<Theme>;
}

/**
 * Doctor portrait built on the centralized ProfileAvatar so every clinician
 * avatar shares the same circular crop, fallback and accessible conventions.
 */
export function DoctorAvatar({ fullName, photoPath, size = 40, ring = false, alt, sx }: DoctorAvatarProps) {
  return (
    <ProfileAvatar
      fullName={fullName}
      photoPath={photoPath}
      kind="doctor"
      size={size}
      ring={ring}
      alt={alt ?? doctorName(fullName)}
      sx={sx}
    />
  );
}
