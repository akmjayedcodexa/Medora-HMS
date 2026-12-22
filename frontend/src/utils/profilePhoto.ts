export const MAX_PROFILE_PHOTO_BYTES = 5 * 1024 * 1024;
export const ALLOWED_PROFILE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PROFILE_PHOTO_SIZE = 512;

/** Client-side pre-check (the server validates the real file signature and size as well). */
export function validateProfilePhotoFile(file: File): string | null {
  const type = file.type.toLowerCase();
  const extensionAllowed = /\.(jpe?g|png|webp)$/i.test(file.name);
  if (!ALLOWED_PROFILE_PHOTO_TYPES.includes(type) && !(type === '' && extensionAllowed)) {
    return 'Photo must be a JPEG, PNG or WebP image.';
  }
  if (file.size === 0) return 'Choose a non-empty JPEG, PNG or WebP image.';
  if (file.size > MAX_PROFILE_PHOTO_BYTES) return 'Photo must be 5 MB or smaller.';
  return null;
}

async function loadImage(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, cleanup: () => bitmap.close() };
    } catch {
      // Fall through to the <img> decoder for browsers with partial createImageBitmap support.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Unreadable image'));
      element.src = url;
    });
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, cleanup: () => URL.revokeObjectURL(url) };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

/**
 * Center-crop an uploaded image to a square and resize it so avatars load
 * quickly and storage stays small. Output is a JPEG quality 0.86 image.
 */
export async function prepareSquareProfilePhoto(file: File): Promise<File> {
  const problem = validateProfilePhotoFile(file);
  if (problem) throw new Error(problem);
  const loaded = await loadImage(file);
  try {
    if (!loaded.width || !loaded.height) throw new Error('Unreadable image');
    const side = Math.min(loaded.width, loaded.height);
    const sx = Math.floor((loaded.width - side) / 2);
    const sy = Math.floor((loaded.height - side) / 2);
    const target = Math.min(PROFILE_PHOTO_SIZE, side);
    const canvas = document.createElement('canvas');
    canvas.width = target;
    canvas.height = target;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, target, target);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(loaded.source, sx, sy, side, side, 0, 0, target, target);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
    if (!blob) return file;
    const baseName = (file.name || 'profile').replace(/\.[^.]+$/, '')
      .replace(/[^a-z0-9_-]+/gi, '-')
      .replace(/^-+|-+$/g, '') || 'profile';
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } finally {
    loaded.cleanup();
  }
}
