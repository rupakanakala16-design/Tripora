// Edge + Node compatible Web Crypto session token helpers for Tripora customer auth.

export const CUSTOMER_AUTH_COOKIE = "tripora_auth_session";
export const OWNER_SESSION_COOKIE = "tripora_owner_session";
export const SUPABASE_ACCESS_COOKIE = "tripora_sb_access";
export const SUPABASE_REFRESH_COOKIE = "tripora_sb_refresh";
export const OAUTH_PKCE_COOKIE = "tripora_oauth_pkce";

export interface CustomerSessionPayload {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  authProvider: "google" | "email";
  authSource: "supabase" | "local";
  role: "customer";
  visitorId: string;
  rememberMe: boolean;
  iat: number;
  exp: number;
}

export interface OwnerSessionPayload {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  authProvider: "google";
  role: "owner" | "admin";
  iat: number;
  exp: number;
}

function getAuthSecretMaterial(): string {
  const configured =
    process.env.AUTH_SESSION_SECRET ||
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";
  if (configured.trim().length >= 16) {
    return configured.trim();
  }
  return "tripora-local-dev-auth-session-fallback-key";
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(input: string): Uint8Array {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((input.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

async function importHmacKey(): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyBytes = enc.encode(getAuthSecretMaterial());
  return crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function signCustomerSessionCookie(
  payload: CustomerSessionPayload
): Promise<string> {
  const enc = new TextEncoder();
  const encodedPayload = toBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(encodedPayload));
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${encodedPayload}.${sig}`;
}

export async function verifyCustomerSessionCookie(
  rawCookie: string | undefined | null
): Promise<CustomerSessionPayload | null> {
  if (!rawCookie) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey();
    const sigBytes = fromBase64Url(receivedSig);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      enc.encode(encodedPayload)
    );
    if (!valid) return null;

    const jsonStr = new TextDecoder().decode(fromBase64Url(encodedPayload));
    const parsed = JSON.parse(jsonStr) as Partial<CustomerSessionPayload>;

    if (
      !parsed ||
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      parsed.role !== "customer" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      userId: parsed.userId,
      email: parsed.email,
      fullName: typeof parsed.fullName === "string" && parsed.fullName ? parsed.fullName : parsed.email.split("@")[0] || "Traveller",
      avatarUrl: typeof parsed.avatarUrl === "string" ? parsed.avatarUrl : null,
      authProvider: parsed.authProvider === "google" ? "google" : "email",
      authSource: parsed.authSource === "supabase" ? "supabase" : "local",
      role: "customer",
      visitorId: typeof parsed.visitorId === "string" && parsed.visitorId ? parsed.visitorId : `usr_${parsed.userId}`,
      rememberMe: Boolean(parsed.rememberMe),
      iat: typeof parsed.iat === "number" ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function signOwnerSessionCookie(
  payload: OwnerSessionPayload
): Promise<string> {
  const enc = new TextEncoder();
  const encodedPayload = toBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(encodedPayload));
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${encodedPayload}.${sig}`;
}

export async function verifyOwnerSessionCookie(
  rawCookie: string | undefined | null
): Promise<OwnerSessionPayload | null> {
  if (!rawCookie) return null;
  const parts = rawCookie.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return null;

  try {
    const enc = new TextEncoder();
    const key = await importHmacKey();
    const sigBytes = fromBase64Url(receivedSig);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      enc.encode(encodedPayload)
    );
    if (!valid) return null;

    const jsonStr = new TextDecoder().decode(fromBase64Url(encodedPayload));
    const parsed = JSON.parse(jsonStr) as Partial<OwnerSessionPayload>;

    if (
      !parsed ||
      typeof parsed.userId !== "string" ||
      typeof parsed.email !== "string" ||
      (parsed.role !== "owner" && parsed.role !== "admin") ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }

    return {
      userId: parsed.userId,
      email: parsed.email,
      fullName:
        typeof parsed.fullName === "string" && parsed.fullName
          ? parsed.fullName
          : parsed.email.split("@")[0] || "Owner",
      avatarUrl: typeof parsed.avatarUrl === "string" ? parsed.avatarUrl : null,
      authProvider: "google",
      role: parsed.role,
      iat: typeof parsed.iat === "number" ? parsed.iat : 0,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export function sanitizeInternalRedirect(raw: string | null | undefined, fallback = "/"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("\\")) {
    return fallback;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.startsWith("/login") ||
    lower.startsWith("/owner") ||
    lower.startsWith("/auth/callback") ||
    lower.includes("javascript:")
  ) {
    return fallback;
  }
  return trimmed;
}

export function sanitizeOwnerRedirect(raw: string | null | undefined, fallback = "/owner"): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("\\")) {
    return fallback;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower === "/owner/login" ||
    lower.startsWith("/owner/login?") ||
    !lower.startsWith("/owner") ||
    lower.includes("javascript:")
  ) {
    return fallback;
  }
  return trimmed;
}
