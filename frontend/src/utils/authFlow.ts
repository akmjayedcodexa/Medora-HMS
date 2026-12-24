/** Prefer URL-fragment tokens (never sent to servers/access logs) with legacy query fallback. */
export function extractAuthToken(hashValue: string, searchValue: string): string {
  const normalizedHash = hashValue.startsWith('#') ? hashValue.slice(1) : hashValue;
  const normalizedSearch = searchValue.startsWith('?') ? searchValue.slice(1) : searchValue;
  const fromHash = new URLSearchParams(normalizedHash).get('token');
  if (fromHash) return fromHash.trim();
  return (new URLSearchParams(normalizedSearch).get('token') ?? '').trim();
}

/** Only allow same-origin absolute-path redirects (reject protocol-relative and backslash tricks). */
export function safeInternalRedirect(value: string | null | undefined): string {
  if (!value) return '/';
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/';
  return value;
}
