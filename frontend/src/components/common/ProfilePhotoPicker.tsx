import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { Box, Button, Typography } from '@mui/material';
import { Trash2, Upload } from 'lucide-react';
import { ProfileAvatar, type ProfilePhotoKind } from './ProfileAvatar';
import { prepareSquareProfilePhoto, validateProfilePhotoFile } from '../../utils/profilePhoto';

const FONT = '"Manrope Variable", Manrope, "Inter Variable", sans-serif';
const NAVY = '#10263C';
const MUTED = '#64748B';
const TEAL = '#0E9388';

interface ProfilePhotoPickerProps {
  fullName: string;
  kind: ProfilePhotoKind;
  entityId?: number | null;
  currentPhotoPath?: string | null;
  photo: File | null;
  removePhoto: boolean;
  onPhotoChange: (file: File | null) => void;
  onRemoveChange: (remove: boolean) => void;
  disabled?: boolean;
  size?: number;
  helperText?: string;
  title?: string;
}

/** Shared upload / preview / replace / remove control for every profile type. */
export function ProfilePhotoPicker({
  fullName,
  kind,
  entityId,
  currentPhotoPath,
  photo,
  removePhoto,
  onPhotoChange,
  onRemoveChange,
  disabled = false,
  size = 72,
  helperText,
  title = 'Profile photo',
}: ProfilePhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!photo) {
      setPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(photo);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const existingVisible = Boolean(currentPhotoPath) && !removePhoto;
  const hasPhoto = Boolean(photo) || existingVisible;
  const caption =
    helperText ??
    (photo
      ? 'Selected photo will be cropped to a square and saved with this profile.'
      : removePhoto && currentPhotoPath
        ? 'Current photo will be removed when you save. Upload a new image to keep one instead.'
        : currentPhotoPath
          ? 'JPEG, PNG or WebP, up to 5 MB. Upload a new image to replace the current photo.'
          : 'Optional. JPEG, PNG or WebP, up to 5 MB. Without a photo, initials are shown.');

  const handleSelect = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const problem = validateProfilePhotoFile(file);
    if (problem) {
      setError(problem);
      event.target.value = '';
      return;
    }
    setProcessing(true);
    try {
      const prepared = await prepareSquareProfilePhoto(file);
      setError(null);
      onRemoveChange(false);
      onPhotoChange(prepared);
    } catch {
      setError('Choose a valid JPEG, PNG or WebP image.');
    } finally {
      setProcessing(false);
      event.target.value = '';
    }
  };

  const handleRemove = () => {
    onPhotoChange(null);
    onRemoveChange(Boolean(currentPhotoPath));
    setError(null);
  };

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 2,
        p: '14px 16px',
        borderRadius: '12px',
        border: '1px solid #E2EAF1',
        backgroundColor: '#F8FBFC',
        flexWrap: 'wrap',
      }}
    >
      <ProfileAvatar
        fullName={fullName || 'New profile'}
        photoPath={existingVisible ? currentPhotoPath : null}
        kind={kind}
        entityId={entityId}
        size={size}
        ring
        srcOverride={previewUrl}
      />
      <Box sx={{ flex: '1 1 210px', minWidth: 0 }}>
        <Typography component="div" sx={{ fontFamily: FONT, fontWeight: 700, fontSize: '0.86rem', color: NAVY, lineHeight: 1.3 }}>
          {title}
        </Typography>
        <Typography sx={{ color: MUTED, fontSize: '0.745rem', mt: '3px', lineHeight: 1.45 }}>{caption}</Typography>
        {error && (
          <Typography role="alert" sx={{ color: '#B42318', fontSize: '0.73rem', mt: '4px', fontWeight: 600 }}>
            {error}
          </Typography>
        )}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap', mt: 1.1 }}>
          <Button
            type="button"
            size="small"
            variant="outlined"
            startIcon={<Upload size={13} />}
            disabled={disabled || processing}
            onClick={() => inputRef.current?.click()}
            sx={{
              height: 32,
              px: '11px',
              borderRadius: '8px',
              borderColor: '#CFDCE8',
              color: NAVY,
              fontWeight: 700,
              fontSize: '0.76rem',
              backgroundColor: '#FFFFFF',
              '&:hover': { borderColor: TEAL, backgroundColor: '#F2FBFA' },
            }}
          >
            {processing ? 'Preparing…' : hasPhoto ? 'Replace photo' : 'Upload photo'}
          </Button>
          {hasPhoto && (
            <Button
              type="button"
              size="small"
              color="inherit"
              startIcon={<Trash2 size={13} />}
              disabled={disabled || processing}
              onClick={handleRemove}
              sx={{ height: 32, px: '9px', borderRadius: '8px', color: '#5B6E82', fontWeight: 600, fontSize: '0.76rem' }}
            >
              Remove photo
            </Button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            aria-label="Profile photo file"
            onChange={handleSelect}
          />
        </Box>
      </Box>
    </Box>
  );
}
