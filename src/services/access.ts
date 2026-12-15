const STORAGE_KEY = "fokalview_beta_access_code";
const EMAIL_STORAGE_KEY = "fokalview_beta_user_email";

export function getStoredAccessCode() {
  return sessionStorage.getItem(STORAGE_KEY) || "";
}

export function getStoredUserEmail() {
  return sessionStorage.getItem(EMAIL_STORAGE_KEY) || "";
}

export function hasStoredUserEmail() {
  return Boolean(getStoredUserEmail());
}

export function storeAccessCode(code: string, email = "") {
  sessionStorage.setItem(STORAGE_KEY, code);
  const normalizedEmail = normalizeEmail(email);
  if (normalizedEmail) {
    sessionStorage.setItem(EMAIL_STORAGE_KEY, normalizedEmail);
  } else {
    sessionStorage.removeItem(EMAIL_STORAGE_KEY);
  }
}

export function clearStoredAccess() {
  sessionStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(EMAIL_STORAGE_KEY);
}

export type VerifiedAuthSession = {
  authenticated: true;
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    emailVerified: boolean;
  };
  userId: string;
  candidateId?: string;
  organizationId?: string;
  role?: string;
  permissions?: string[];
};

// Returns null only when the server says the person is signed out (401).
// Any other failure throws, so a brief outage is not mistaken for a sign-out.
export async function getVerifiedAuthSession(): Promise<VerifiedAuthSession | null> {
  const response = await fetch("/api/auth/session", {
    credentials: "same-origin",
    headers: { Accept: "application/json" }
  });

  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`Session check failed (${response.status}).`);
  const payload = await response.json();
  return payload.authenticated ? (payload as VerifiedAuthSession) : null;
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}
