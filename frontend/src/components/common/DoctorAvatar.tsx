import { useEffect, useState } from 'react';
import { Avatar, type SxProps, type Theme } from '@mui/material';
import { doctorName, initials } from '../../utils/format';

const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';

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
 * Circular doctor portrait with an initials fallback. When the stored photo is
 * missing or fails to load (404, unsupported image, offline), the initials are
 * rendered instead so the directory never shows broken images.
 */
export function DoctorAvatar({ fullName, photoPath, size = 40, ring = false, alt, sx }: DoctorAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoPath]);

  const showPhoto = Boolean(photoPath) && !failed;

  return (
    <Avatar
      alt={alt ?? doctorName(fullName)}
      src={showPhoto ? (photoPath as string) : undefined}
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
          fontFamily: FONT,
          fontWeight: 800,
          fontSize: Math.max(11, Math.round(size * 0.33)),
          letterSpacing: '-0.01em',
          color: '#16324F',
          backgroundColor: '#E7EFF6',
          border: '1px solid #D8E3EE',
          '& img': { objectFit: 'cover', objectPosition: 'center top', width: '100%', height: '100%' },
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
      {initials(fullName || 'Doctor')}
    </Avatar>
  );
}
