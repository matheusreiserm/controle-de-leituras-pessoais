const TOKEN_KEY = 'google_drive_oauth_token';
const TIME_KEY = 'google_drive_oauth_token_time';
const MAX_AGE = 50 * 60 * 1000;
let cached: { token: string; savedAt: number } | null = null;

function clearLegacyLocalStorageToken(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(TIME_KEY);
    }
  } catch {
    /* Storage is optional when unavailable (e.g. Node tests or restricted browsers). */
  }
}

export function setAccessToken(token: string | null): void {
  cached = token ? { token, savedAt: Date.now() } : null;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (cached) {
        window.sessionStorage.setItem(TOKEN_KEY, cached.token);
        window.sessionStorage.setItem(TIME_KEY, String(cached.savedAt));
      } else {
        window.sessionStorage.removeItem(TOKEN_KEY);
        window.sessionStorage.removeItem(TIME_KEY);
      }
    }
  } catch {
    /* Memory-only operation when sessionStorage is unavailable. */
  }
  if (!cached) {
    clearLegacyLocalStorageToken();
  }
}

export function getAccessToken(): string | null {
  if (!cached) {
    try {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const token = window.sessionStorage.getItem(TOKEN_KEY);
        const savedAt = Number(window.sessionStorage.getItem(TIME_KEY));
        if (token && Number.isFinite(savedAt) && savedAt > 0) {
          cached = { token, savedAt };
        }
      }
    } catch {
      /* Storage is optional. */
    }
  }
  if (!cached) return null;
  const age = Date.now() - cached.savedAt;
  if (!Number.isFinite(age) || age < 0 || age >= MAX_AGE) {
    setAccessToken(null);
    return null;
  }
  return cached.token;
}

export function hasActiveDriveToken(): boolean {
  return getAccessToken() !== null;
}
