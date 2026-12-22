import { useEffect, useState } from 'react';
import { api } from '../services/api';

export type ProtectedPhotoKind = 'patient' | 'user';

const cache = new Map<string, Promise<string>>();
const objectUrls: string[] = [];

function endpoint(kind: ProtectedPhotoKind, entityId: number): string {
  return kind === 'patient' ? `/patients/${entityId}/photo` : `/users/${entityId}/photo`;
}

function loadProtectedPhoto(kind: ProtectedPhotoKind, entityId: number, version: string): Promise<string> {
  const key = `${kind}:${entityId}:${version}`;
  const existing = cache.get(key);
  if (existing) return existing;
  const request = api
    .get<Blob>(endpoint(kind, entityId), { responseType: 'blob' })
    .then((response) => {
      const url = URL.createObjectURL(response.data);
      objectUrls.push(url);
      return url;
    })
    .catch((error) => {
      cache.delete(key);
      throw error;
    });
  cache.set(key, request);
  return request;
}

/** Drop cached protected photo blobs (called on sign-out so another session can never reuse them). */
export function clearProtectedPhotoCache(): void {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.length = 0;
  cache.clear();
}

/** Resolve an authenticated, access-controlled photo URL for a patient or staff account. */
export function useProtectedPhotoUrl(
  kind: ProtectedPhotoKind | null | undefined,
  entityId: number | null | undefined,
  photoPath: string | null | undefined,
): string | null {
  const [src, setSrc] = useState<string | null>(null);
  const version = photoPath ?? null;
  useEffect(() => {
    if (!kind || !entityId || !version) {
      setSrc(null);
      return undefined;
    }
    let active = true;
    setSrc(null);
    loadProtectedPhoto(kind, entityId, version)
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc(null);
      });
    return () => {
      active = false;
    };
  }, [kind, entityId, version]);
  return src;
}
