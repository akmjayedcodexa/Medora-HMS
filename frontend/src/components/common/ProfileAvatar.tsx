import { useEffect, useState } from 'react';
import { Avatar, type SxProps, type Theme } from '@mui/material';
import { initials } from '../../utils/format';
import { useProtectedPhotoUrl } from '../../utils/protectedPhotos';

const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';

export type ProfilePhotoKind = 'doctor' | 'patient' | 'user';

interface ProfileAvatarProps {
  fullName: string;
  photoPath?: string | null;
  /** Where the photo lives: doctors are served from the managed doctors path; patients/users use protected endpoints. */
  kind?: ProfilePhotoKind;
  /** Entity id used to request protected patient/staff photos. */
  entityId?: number | null;
  /** Diameter in pixels. */
  size?: number;
  /** White ring + soft shadow for large profile portraits. */
  ring?: boolean;
  alt?: string;
  /** Use light avatar chrome on dark surfaces (sidebar). */
  onDark?: boolean;
  /** Direct src override for local previews (bypasses protected photo fetching). */
  srcOverride?: string | null;
  className?: string;
  sx?: SxProps<Theme>;
}

/**
 * Central circular profile avatar used everywhere a person is shown.
 * - Doctors load their managed /uploads/doctors photo directly.
 * - Patients and staff accounts fetch their photo through authenticated, access-controlled endpoints.
 * - Falls back to initials when no photo exists or loading fails.
 */
export function ProfileAvatar({
  fullName,
  photoPath,
  kind,
  entityId,
  size = 40,
  ring = false,
  alt,
  onDark = false,
  srcOverride = null,
  className,
  sx,
}: ProfileAvatarProps) {
  const protectedKind = !srcOverride && (kind === 'patient' || kind === 'user') ? kind : null;
  const protectedSrc = useProtectedPhotoUrl(protectedKind, entityId, photoPath);
  const directSrc =
    srcOverride ??
    (kind === 'doctor' || (!protectedKind && Boolean(photoPath) && photoPath!.startsWith('/uploads/doctors/')) ? (photoPath as string) : null);
  const src = protectedKind ? protectedSrc : directSrc;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src, photoPath]);

  const showImage = Boolean(src) && !failed;
  const initialsSize = Math.max(10, Math.round(size * 0.34));

  return (
    <Avatar
      alt={alt ?? (fullName || 'Profile photo')}
      className={className}
      src={showImage ? (src as string) : undefined}
      imgProps={{
        loading: 'lazy',
        draggable: false,
        onError: () => setFailed(true),
      }}
      sx={[
        {
          width: size,
          height: size,
          flexShrink: 0,
          borderRadius: '50%',
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: initialsSize,
          letterSpacing: '-0.005em',
          color: onDark ? '#F8FAFC' : '#16324F',
          backgroundColor: onDark ? 'rgba(255, 255, 255, 0.14)' : '#E7EFF6',
          border: onDark ? '1px solid rgba(255, 255, 255, 0.2)' : '1px solid #D8E3EE',
          '& img': { objectFit: 'cover', objectPosition: 'center', width: '100%', height: '100%' },
        },
        ...(ring
          ? [
              {
                border: '3px solid #FFFFFF',
                boxShadow: '0 0 0 1px #D8E3EE, 0 10px 24px rgba(16, 38, 60, 0.12)',
              },
            ]
          : []),
        ...(Array.isArray(sx) ? sx : [sx]),
      ]}
    >
      {initials(fullName || '?')}
    </Avatar>
  );
}
