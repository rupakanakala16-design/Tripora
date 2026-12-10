import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { NextRequest, NextResponse } from "next/server";
import {
  CUSTOMER_AUTH_COOKIE,
  OAUTH_PKCE_COOKIE,
  SUPABASE_ACCESS_COOKIE,
  SUPABASE_REFRESH_COOKIE,
  sanitizeInternalRedirect,
  sanitizeOwnerRedirect,
  signCustomerSessionCookie,
  verifyCustomerSessionCookie,
  type CustomerSessionPayload,
} from "./auth-edge";
import {
  attachGuestSessionCookie,
  createSignedGuestCookieValue,
  GUEST_SESSION_COOKIE,
} from "./booking-security";
import { isSupabaseWriteConfigured, supabaseRest } from "./supabase";

export interface PublicCustomerUser {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  authProvider: "google" | "email";
  authSource: "supabase" | "local";
  role: "customer";
  visitorId: string;
}

interface LocalAuthUserRecord {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  phone: string | null;
  avatarUrl: string | null;
  authProvider: "email";
  role: "customer";
  visitorId: string;
  createdAt: string;
  updatedAt: string;
}

interface LocalAuthStore {
  users: LocalAuthUserRecord[];
}

const LOCAL_AUTH_FILE = path.join(os.tmpdir(), "tripora-auth-store-v1.json");
let authFileLock: Promise<void> = Promise.resolve();

function withAuthLock<T>(fn: () => Promise<T>): Promise<T> {
  const next = authFileLock.then(fn, fn);
  authFileLock = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function readLocalAuthStore(): Promise<LocalAuthStore> {
  try {
    const raw = await fs.readFile(LOCAL_AUTH_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalAuthStore>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
    };
  } catch {
    return { users: [] };
  }
}

async function writeLocalAuthStore(store: LocalAuthStore): Promise<void> {
  await fs.writeFile(LOCAL_AUTH_FILE, JSON.stringify(store, null, 2), "utf8");
}

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

export function isSupabaseCustomerAuthConfigured(): boolean {
  return Boolean(getSupabaseAuthBase());
}

function getSupabaseAuthBase(): { url: string; anonKey: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "")
    .trim()
    .replace(/\/+$/, "");
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
  if (!url || !anonKey) return null;
  if (url.includes("your-project-id") || anonKey.includes("your-supabase-anon-key")) {
    return null;
  }
  return { url, anonKey };
}

export function resolveRequestOrigin(request: NextRequest): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) {
    return `${forwardedProto || "https"}://${forwardedHost}`;
  }
  const host = request.headers.get("host")?.trim();
  if (host) {
    const proto = request.nextUrl.protocol || "http:";
    return `${proto}//${host}`;
  }
  return request.nextUrl.origin;
}

export function validateEmailFormat(email: string): string | null {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return null;
  }
  return normalized;
}

export function validatePasswordStrength(password: string): { ok: true } | { ok: false; error: string } {
  if (typeof password !== "string" || password.length < 8) {
    return { ok: false, error: "Password must be at least 8 characters long." };
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return {
      ok: false,
      error: "Password must include at least one letter and one number.",
    };
  }
  return { ok: true };
}

interface SupabaseAuthUserPayload {
  id: string;
  email?: string;
  user_metadata?: {
    full_name?: string;
    name?: string;
    avatar_url?: string;
    picture?: string;
    phone?: string;
  };
  app_metadata?: {
    provider?: string;
  };
}

interface SupabaseTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: SupabaseAuthUserPayload;
  error?: string;
  error_description?: string;
  msg?: string;
  message?: string;
}

async function revokeSupabaseAccessToken(accessToken: string | undefined | null): Promise<void> {
  const sb = getSupabaseAuthBase();
  if (!sb || !accessToken) return;
  try {
    await fetch(`${sb.url}/auth/v1/logout`, {
      method: "POST",
      headers: {
        apikey: sb.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });
  } catch {
    // Ignore remote revoke errors
  }
}

async function getProfileByUserIdFromDb(userId: string): Promise<{
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  avatar_url: string | null;
  role: string | null;
} | null> {
  if (!isSupabaseWriteConfigured()) {
    return null;
  }
  const res = await supabaseRest<
    Array<{
      id: string;
      email: string | null;
      full_name: string | null;
      phone: string | null;
      avatar_url: string | null;
      role: string | null;
    }>
  >(
    `profiles?id=eq.${encodeURIComponent(userId)}&select=id,email,full_name,phone,avatar_url,role`,
    { requireWriteKey: true }
  );
  return res.ok && Array.isArray(res.data) && res.data.length > 0 ? res.data[0] : null;
}

async function syncCustomerProfileInDb(input: {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  authProvider: "google" | "email";
}): Promise<{ phone: string | null; role: "customer" | "owner" | "admin" }> {
  if (!isSupabaseWriteConfigured()) {
    return { phone: null, role: "customer" };
  }

  // Always preserve existing DB role and default new public signups strictly to customer.
  const existing = await getProfileByUserIdFromDb(input.id);
  const nowIso = new Date().toISOString();

  if (existing) {
    await supabaseRest(
      `profiles?id=eq.${encodeURIComponent(input.id)}`,
      {
        method: "PATCH",
        requireWriteKey: true,
        body: {
          email: input.email,
          full_name: existing.full_name || input.fullName,
          avatar_url: input.avatarUrl || existing.avatar_url || null,
          auth_provider: input.authProvider,
          last_sign_in_at: nowIso,
          updated_at: nowIso,
        },
      }
    );
    const preservedRole =
      existing.role === "owner" || existing.role === "admin" ? existing.role : "customer";
    return { phone: existing.phone ?? null, role: preservedRole };
  }

  await supabaseRest("profiles", {
    method: "POST",
    requireWriteKey: true,
    prefer: "resolution=merge-duplicates",
    body: {
      id: input.id,
      email: input.email,
      full_name: input.fullName,
      avatar_url: input.avatarUrl,
      auth_provider: input.authProvider,
      role: "customer",
      last_sign_in_at: nowIso,
      updated_at: nowIso,
    },
  });

  return { phone: null, role: "customer" };
}

function deriveUserVisitorId(userId: string): {
  visitorId: string;
  guestCookieToSet: string | null;
} {
  const derived = `usr_${userId.replace(/[^a-zA-Z0-9_-]/g, "")}`.slice(0, 64);
  return {
    visitorId: derived,
    guestCookieToSet: createSignedGuestCookieValue(derived),
  };
}

export async function attachCustomerAuthCookies(input: {
  response: NextResponse;
  user: PublicCustomerUser;
  rememberMe: boolean;
  supabaseAccessToken?: string | null;
  supabaseRefreshToken?: string | null;
  guestCookieToSet?: string | null;
}): Promise<NextResponse> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSeconds = input.rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
  const payload: CustomerSessionPayload = {
    userId: input.user.id,
    email: input.user.email,
    fullName: input.user.fullName,
    avatarUrl: input.user.avatarUrl,
    authProvider: input.user.authProvider,
    authSource: input.user.authSource,
    role: "customer",
    visitorId: input.user.visitorId,
    rememberMe: input.rememberMe,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  };

  const signed = await signCustomerSessionCookie(payload);
  const cookieOpts = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(input.rememberMe ? { maxAge: ttlSeconds } : {}),
  };

  input.response.cookies.set(CUSTOMER_AUTH_COOKIE, signed, cookieOpts);

  if (input.supabaseAccessToken) {
    input.response.cookies.set(SUPABASE_ACCESS_COOKIE, input.supabaseAccessToken, cookieOpts);
  }
  if (input.supabaseRefreshToken) {
    input.response.cookies.set(SUPABASE_REFRESH_COOKIE, input.supabaseRefreshToken, cookieOpts);
  }
  if (input.guestCookieToSet) {
    attachGuestSessionCookie(input.response, input.guestCookieToSet);
  }
  return input.response;
}

export function clearCustomerAuthCookies(response: NextResponse): NextResponse {
  const expired = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  };
  response.cookies.set(CUSTOMER_AUTH_COOKIE, "", expired);
  response.cookies.set(SUPABASE_ACCESS_COOKIE, "", expired);
  response.cookies.set(SUPABASE_REFRESH_COOKIE, "", expired);
  response.cookies.set(OAUTH_PKCE_COOKIE, "", expired);
  response.cookies.set(GUEST_SESSION_COOKIE, "", expired);
  return response;
}

export async function resolveAuthenticatedVisitor(request: NextRequest): Promise<{
  session: CustomerSessionPayload;
  visitorId: string;
} | null> {
  const session = await getAuthenticatedCustomerSession(request);
  if (!session) return null;
  return {
    session,
    visitorId: session.visitorId,
  };
}

export async function getAuthenticatedCustomerSession(
  request: NextRequest
): Promise<CustomerSessionPayload | null> {
  const raw = request.cookies.get(CUSTOMER_AUTH_COOKIE)?.value;
  const verified = await verifyCustomerSessionCookie(raw);
  if (!verified) return null;

  // If Supabase Auth tokens are configured and present for a supabase session, optionally refresh near expiry
  if (verified.authSource === "supabase") {
    const sb = getSupabaseAuthBase();
    const accessToken = request.cookies.get(SUPABASE_ACCESS_COOKIE)?.value;
    if (sb && !accessToken) {
      return null;
    }
  }

  return verified;
}

export async function buildGoogleOAuthRedirect(input: {
  request: NextRequest;
  redirectTo: string;
  rememberMe: boolean;
  portal?: "customer" | "owner";
}): Promise<
  | { ok: true; authorizeUrl: string; pkceCookieValue: string }
  | { ok: false; status: number; code: string; error: string }
> {
  const sb = getSupabaseAuthBase();
  const portal: "customer" | "owner" = input.portal === "owner" ? "owner" : "customer";
  if (!sb) {
    return {
      ok: false,
      status: 503,
      code: "SUPABASE_AUTH_NOT_CONFIGURED",
      error:
        "Google Sign-In requires NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and Google provider enabled in your Supabase project.",
    };
  }

  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");

  const origin = resolveRequestOrigin(input.request);
  const callbackUrl = `${origin}/auth/callback`;

  const authParams = new URLSearchParams({
    provider: "google",
    redirect_to: callbackUrl,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "select_account",
  });

  const safeNext =
    portal === "owner"
      ? sanitizeOwnerRedirect(input.redirectTo, "/owner")
      : sanitizeInternalRedirect(input.redirectTo, "/");

  const pkceRaw = Buffer.from(
    JSON.stringify({
      verifier: codeVerifier,
      next: safeNext,
      rememberMe: input.rememberMe,
      portal,
      iat: Math.floor(Date.now() / 1000),
    }),
    "utf8"
  ).toString("base64url");

  const sigSecret =
    process.env.AUTH_SESSION_SECRET ||
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    sb.anonKey;
  const sig = crypto.createHmac("sha256", sigSecret).update(pkceRaw).digest("base64url");

  return {
    ok: true,
    authorizeUrl: `${sb.url}/auth/v1/authorize?${authParams.toString()}`,
    pkceCookieValue: `${pkceRaw}.${sig}`,
  };
}

export function verifyOAuthPkceCookie(
  request: NextRequest
): { verifier: string; next: string; rememberMe: boolean; portal: "customer" | "owner" } | null {
  const sb = getSupabaseAuthBase();
  const raw = request.cookies.get(OAUTH_PKCE_COOKIE)?.value;
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const sigSecret =
    process.env.AUTH_SESSION_SECRET ||
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    sb?.anonKey ||
    "tripora-local-dev-pkce";
  const expected = crypto.createHmac("sha256", sigSecret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!decoded || typeof decoded.verifier !== "string") return null;
    const now = Math.floor(Date.now() / 1000);
    if (typeof decoded.iat !== "number" || now - decoded.iat > 900) return null;
    const portal: "customer" | "owner" = decoded.portal === "owner" ? "owner" : "customer";
    return {
      verifier: decoded.verifier,
      next:
        portal === "owner"
          ? sanitizeOwnerRedirect(decoded.next, "/owner")
          : sanitizeInternalRedirect(decoded.next, "/"),
      rememberMe: Boolean(decoded.rememberMe),
      portal,
    };
  } catch {
    return null;
  }
}

export async function exchangeSupabasePkceCode(input: {
  request: NextRequest;
  code: string;
  verifier: string;
  portal?: "customer" | "owner";
}): Promise<
  | {
      ok: true;
      portal: "customer";
      user: PublicCustomerUser;
      accessToken: string;
      refreshToken: string;
      guestCookieToSet: string | null;
    }
  | {
      ok: true;
      portal: "owner";
      ownerUser: {
        id: string;
        email: string;
        fullName: string;
        avatarUrl: string | null;
        role: "owner" | "admin";
      };
    }
  | { ok: false; status: number; code?: string; error: string }
> {
  const sb = getSupabaseAuthBase();
  const portal: "customer" | "owner" = input.portal === "owner" ? "owner" : "customer";
  if (!sb) {
    return { ok: false, status: 503, error: "Supabase Auth is not configured." };
  }

  try {
    const res = await fetch(`${sb.url}/auth/v1/token?grant_type=pkce`, {
      method: "POST",
      headers: {
        apikey: sb.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        auth_code: input.code,
        code_verifier: input.verifier,
      }),
      cache: "no-store",
    });

    const json = (await res.json().catch(() => null)) as SupabaseTokenResponse | null;
    if (!res.ok || !json?.access_token || !json.user?.id || !json.user.email) {
      return {
        ok: false,
        status: res.status || 401,
        error:
          json?.error_description ||
          json?.msg ||
          json?.message ||
          "Google authentication verification failed.",
      };
    }

    const meta = json.user.user_metadata || {};
    const email = json.user.email.toLowerCase();
    const fullName =
      (meta.full_name || meta.name || email.split("@")[0] || "Traveller").trim();
    const avatarUrl = (meta.avatar_url || meta.picture || null) as string | null;
    const provider = json.user.app_metadata?.provider === "google" ? "google" : "email";

    if (portal === "owner") {
      const existingProfile = await getProfileByUserIdFromDb(json.user.id);
      if (
        !existingProfile ||
        (existingProfile.role !== "owner" && existingProfile.role !== "admin")
      ) {
        await revokeSupabaseAccessToken(json.access_token);
        return {
          ok: false,
          status: 403,
          code: "owner_access_denied",
          error:
            "This Google account is not authorized for Owner Portal access. Please sign in through the Customer Portal.",
        };
      }

      const nowIso = new Date().toISOString();
      await supabaseRest(
        `profiles?id=eq.${encodeURIComponent(json.user.id)}`,
        {
          method: "PATCH",
          requireWriteKey: true,
          body: {
            email,
            full_name: existingProfile.full_name || fullName,
            avatar_url: avatarUrl || existingProfile.avatar_url || null,
            auth_provider: provider,
            last_sign_in_at: nowIso,
            updated_at: nowIso,
          },
        }
      );

      await revokeSupabaseAccessToken(json.access_token);

      return {
        ok: true,
        portal: "owner",
        ownerUser: {
          id: json.user.id,
          email,
          fullName: (existingProfile.full_name || fullName).trim(),
          avatarUrl: avatarUrl || existingProfile.avatar_url || null,
          role: existingProfile.role,
        },
      };
    }

    const profile = await syncCustomerProfileInDb({
      id: json.user.id,
      email,
      fullName,
      avatarUrl,
      authProvider: provider,
    });

    const { visitorId, guestCookieToSet } = deriveUserVisitorId(json.user.id);

    return {
      ok: true,
      portal: "customer",
      user: {
        id: json.user.id,
        email,
        fullName,
        phone: profile.phone,
        avatarUrl,
        authProvider: provider,
        authSource: "supabase",
        role: "customer",
        visitorId,
      },
      accessToken: json.access_token,
      refreshToken: json.refresh_token || "",
      guestCookieToSet,
    };
  } catch (err) {
    console.error("exchangeSupabasePkceCode error:", err);
    return {
      ok: false,
      status: 502,
      error: "Unable to complete Google sign-in with Supabase Auth.",
    };
  }
}

export async function loginCustomerWithEmail(input: {
  request: NextRequest;
  email: string;
  password: string;
  rememberMe: boolean;
}): Promise<
  | {
      ok: true;
      user: PublicCustomerUser;
      accessToken?: string;
      refreshToken?: string;
      guestCookieToSet: string | null;
    }
  | { ok: false; status: number; error: string }
> {
  const normalizedEmail = validateEmailFormat(input.email);
  if (!normalizedEmail) {
    return { ok: false, status: 400, error: "Please enter a valid email address." };
  }
  if (!input.password || typeof input.password !== "string") {
    return { ok: false, status: 400, error: "Password is required." };
  }

  const sb = getSupabaseAuthBase();
  if (sb) {
    try {
      const res = await fetch(`${sb.url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          apikey: sb.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: normalizedEmail,
          password: input.password,
        }),
        cache: "no-store",
      });

      const json = (await res.json().catch(() => null)) as SupabaseTokenResponse | null;
      if (!res.ok || !json?.access_token || !json.user?.id) {
        return {
          ok: false,
          status: 401,
          error:
            json?.error_description ||
            json?.msg ||
            json?.message ||
            "Invalid email or password.",
        };
      }

      const meta = json.user.user_metadata || {};
      const fullName =
        (meta.full_name || meta.name || normalizedEmail.split("@")[0] || "Traveller").trim();
      const avatarUrl = (meta.avatar_url || meta.picture || null) as string | null;

      const profile = await syncCustomerProfileInDb({
        id: json.user.id,
        email: normalizedEmail,
        fullName,
        avatarUrl,
        authProvider: "email",
      });

      const { visitorId, guestCookieToSet } = deriveUserVisitorId(json.user.id);

      return {
        ok: true,
        user: {
          id: json.user.id,
          email: normalizedEmail,
          fullName,
          phone: profile.phone,
          avatarUrl,
          authProvider: "email",
          authSource: "supabase",
          role: "customer",
          visitorId,
        },
        accessToken: json.access_token,
        refreshToken: json.refresh_token || "",
        guestCookieToSet,
      };
    } catch (err) {
      console.error("Supabase password login error:", err);
      return {
        ok: false,
        status: 502,
        error: "Unable to reach authentication server. Please try again.",
      };
    }
  }

  // Local fallback store when Supabase env vars are not configured yet (uses salted scrypt hashes)
  return withAuthLock(async () => {
    const store = await readLocalAuthStore();
    const matched = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    if (!matched || !verifyPasswordScrypt(input.password, matched.passwordHash)) {
      return { ok: false, status: 401, error: "Invalid email or password." };
    }

    const { visitorId, guestCookieToSet } = deriveUserVisitorId(matched.id);
    if (matched.visitorId !== visitorId) {
      matched.visitorId = visitorId;
      matched.updatedAt = new Date().toISOString();
      await writeLocalAuthStore(store);
    }

    return {
      ok: true,
      user: {
        id: matched.id,
        email: matched.email,
        fullName: matched.fullName,
        phone: matched.phone,
        avatarUrl: matched.avatarUrl,
        authProvider: "email",
        authSource: "local",
        role: "customer",
        visitorId,
      },
      guestCookieToSet,
    };
  });
}

export async function signupCustomerWithEmail(input: {
  request: NextRequest;
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  rememberMe: boolean;
}): Promise<
  | {
      ok: true;
      requiresEmailVerification: boolean;
      message: string;
      user: PublicCustomerUser | null;
      accessToken?: string;
      refreshToken?: string;
      guestCookieToSet?: string | null;
    }
  | { ok: false; status: number; error: string }
> {
  const cleanName = input.fullName.trim();
  if (cleanName.length < 2) {
    return { ok: false, status: 400, error: "Please enter your full name." };
  }
  const normalizedEmail = validateEmailFormat(input.email);
  if (!normalizedEmail) {
    return { ok: false, status: 400, error: "Please enter a valid email address." };
  }
  const pwCheck = validatePasswordStrength(input.password);
  if (!pwCheck.ok) {
    return { ok: false, status: 400, error: pwCheck.error };
  }
  const cleanPhone = input.phone?.trim() ? input.phone.trim().slice(0, 32) : null;

  const sb = getSupabaseAuthBase();
  if (sb) {
    try {
      const origin = resolveRequestOrigin(input.request);
      const res = await fetch(`${sb.url}/auth/v1/signup`, {
        method: "POST",
        headers: {
          apikey: sb.anonKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: normalizedEmail,
          password: input.password,
          data: {
            full_name: cleanName,
            ...(cleanPhone ? { phone: cleanPhone } : {}),
          },
          options: {
            emailRedirectTo: `${origin}/login`,
          },
        }),
        cache: "no-store",
      });

      const json = (await res.json().catch(() => null)) as SupabaseTokenResponse | null;
      if (!res.ok) {
        return {
          ok: false,
          status: res.status || 400,
          error:
            json?.error_description ||
            json?.msg ||
            json?.message ||
            "Unable to create account with provided details.",
        };
      }

      if (!json?.access_token || !json.user?.id) {
        return {
          ok: true,
          requiresEmailVerification: true,
          message:
            "Account created. Please check your inbox to verify your email address, then sign in.",
          user: null,
        };
      }

      await syncCustomerProfileInDb({
        id: json.user.id,
        email: normalizedEmail,
        fullName: cleanName,
        avatarUrl: null,
        authProvider: "email",
      });
      const { visitorId, guestCookieToSet } = deriveUserVisitorId(json.user.id);

      return {
        ok: true,
        requiresEmailVerification: false,
        message: "Welcome to Tripora! Your account is ready.",
        user: {
          id: json.user.id,
          email: normalizedEmail,
          fullName: cleanName,
          phone: cleanPhone,
          avatarUrl: null,
          authProvider: "email",
          authSource: "supabase",
          role: "customer",
          visitorId,
        },
        accessToken: json.access_token,
        refreshToken: json.refresh_token || "",
        guestCookieToSet,
      };
    } catch (err) {
      console.error("Supabase signup error:", err);
      return { ok: false, status: 502, error: "Unable to create account right now." };
    }
  }

  return withAuthLock(async () => {
    const store = await readLocalAuthStore();
    if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return {
        ok: false,
        status: 409,
        error: "An account with this email already exists. Please sign in instead.",
      };
    }

    const userId = crypto.randomUUID();
    const { visitorId, guestCookieToSet } = deriveUserVisitorId(userId);
    const nowIso = new Date().toISOString();
    const newRecord: LocalAuthUserRecord = {
      id: userId,
      email: normalizedEmail,
      passwordHash: hashPasswordScrypt(input.password),
      fullName: cleanName,
      phone: cleanPhone,
      avatarUrl: null,
      authProvider: "email",
      role: "customer",
      visitorId,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.users.push(newRecord);
    await writeLocalAuthStore(store);

    return {
      ok: true,
      requiresEmailVerification: false,
      message: "Welcome to Tripora! Your account has been created.",
      user: {
        id: newRecord.id,
        email: newRecord.email,
        fullName: newRecord.fullName,
        phone: newRecord.phone,
        avatarUrl: null,
        authProvider: "email",
        authSource: "local",
        role: "customer",
        visitorId,
      },
      guestCookieToSet,
    };
  });
}

export async function requestCustomerPasswordReset(input: {
  request: NextRequest;
  email: string;
}): Promise<{ ok: true; message: string } | { ok: false; status: number; error: string }> {
  const normalizedEmail = validateEmailFormat(input.email);
  if (!normalizedEmail) {
    return { ok: false, status: 400, error: "Please enter a valid email address." };
  }

  const sb = getSupabaseAuthBase();
  if (!sb) {
    return {
      ok: false,
      status: 503,
      error:
        "Password reset emails require Supabase Auth configuration in .env.local (NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY).",
    };
  }

  try {
    const origin = resolveRequestOrigin(input.request);
    const res = await fetch(`${sb.url}/auth/v1/recover`, {
      method: "POST",
      headers: {
        apikey: sb.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: normalizedEmail,
        redirect_to: `${origin}/login`,
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as SupabaseTokenResponse | null;
      return {
        ok: false,
        status: res.status || 400,
        error: json?.msg || json?.error_description || "Unable to send reset email.",
      };
    }

    return {
      ok: true,
      message: "If an account exists for that email, password reset instructions have been sent.",
    };
  } catch {
    return { ok: false, status: 502, error: "Network error sending password reset email." };
  }
}

export async function validateOrRefreshSupabaseSession(
  request: NextRequest,
  session: CustomerSessionPayload
): Promise<
  | { valid: true; refreshedAccessToken?: string; refreshedRefreshToken?: string }
  | { valid: false }
> {
  if (session.authSource !== "supabase") {
    return { valid: true };
  }
  const sb = getSupabaseAuthBase();
  if (!sb) {
    return { valid: false };
  }

  const accessToken = request.cookies.get(SUPABASE_ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(SUPABASE_REFRESH_COOKIE)?.value;
  if (!accessToken && !refreshToken) {
    return { valid: false };
  }

  if (accessToken) {
    try {
      const userRes = await fetch(`${sb.url}/auth/v1/user`, {
        method: "GET",
        headers: {
          apikey: sb.anonKey,
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      });
      if (userRes.ok) {
        return { valid: true };
      }
      if (userRes.status >= 500) {
        // Keep session on transient Supabase 5xx outage
        return { valid: true };
      }
    } catch {
      // Transient network error: fallback to refresh attempt or keep valid HMAC session
      if (!refreshToken) return { valid: true };
    }
  }

  if (!refreshToken) {
    return { valid: false };
  }

  try {
    const refreshRes = await fetch(`${sb.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: {
        apikey: sb.anonKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
      cache: "no-store",
    });
    const json = (await refreshRes.json().catch(() => null)) as SupabaseTokenResponse | null;
    if (!refreshRes.ok || !json?.access_token) {
      return { valid: false };
    }
    return {
      valid: true,
      refreshedAccessToken: json.access_token,
      refreshedRefreshToken: json.refresh_token || refreshToken,
    };
  } catch {
    return { valid: true };
  }
}

export async function revokeSupabaseSessionIfPresent(request: NextRequest): Promise<void> {
  const sb = getSupabaseAuthBase();
  const accessToken = request.cookies.get(SUPABASE_ACCESS_COOKIE)?.value;
  if (!sb || !accessToken) return;

  try {
    await fetch(`${sb.url}/auth/v1/logout`, {
      method: "POST",
      headers: {
        apikey: sb.anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      cache: "no-store",
    });
  } catch {
    // Ignore remote revoke errors while still clearing local cookies
  }
}

export async function getCustomerProfile(
  session: CustomerSessionPayload
): Promise<PublicCustomerUser> {
  if (session.authSource === "supabase" && isSupabaseWriteConfigured()) {
    const res = await supabaseRest<Array<{ id: string; full_name: string | null; phone: string | null; avatar_url: string | null; auth_provider: string | null }>>(
      `profiles?id=eq.${encodeURIComponent(session.userId)}&select=id,full_name,phone,avatar_url,auth_provider`,
      { requireWriteKey: true }
    );
    const row = res.ok && Array.isArray(res.data) ? res.data[0] : null;
    if (row) {
      return {
        id: session.userId,
        email: session.email,
        fullName: row.full_name || session.fullName,
        phone: row.phone ?? null,
        avatarUrl: row.avatar_url || session.avatarUrl,
        authProvider: row.auth_provider === "google" ? "google" : session.authProvider,
        authSource: "supabase",
        role: "customer",
        visitorId: session.visitorId,
      };
    }
  }

  if (session.authSource === "local") {
    const store = await readLocalAuthStore();
    const matched = store.users.find((u) => u.id === session.userId);
    if (matched) {
      return {
        id: matched.id,
        email: matched.email,
        fullName: matched.fullName,
        phone: matched.phone,
        avatarUrl: matched.avatarUrl,
        authProvider: "email",
        authSource: "local",
        role: "customer",
        visitorId: session.visitorId,
      };
    }
  }

  return {
    id: session.userId,
    email: session.email,
    fullName: session.fullName,
    phone: null,
    avatarUrl: session.avatarUrl,
    authProvider: session.authProvider,
    authSource: session.authSource,
    role: "customer",
    visitorId: session.visitorId,
  };
}

export async function updateCustomerProfile(input: {
  session: CustomerSessionPayload;
  fullName: string;
  phone: string | null;
}): Promise<{ ok: true; user: PublicCustomerUser } | { ok: false; status: number; error: string }> {
  const cleanName = input.fullName.trim();
  if (cleanName.length < 2) {
    return { ok: false, status: 400, error: "Full name must be at least 2 characters." };
  }
  const cleanPhone = input.phone?.trim() ? input.phone.trim().slice(0, 32) : null;

  if (input.session.authSource === "supabase" && isSupabaseWriteConfigured()) {
    await supabaseRest(
      `profiles?id=eq.${encodeURIComponent(input.session.userId)}`,
      {
        method: "PATCH",
        requireWriteKey: true,
        body: {
          full_name: cleanName,
          phone: cleanPhone,
          updated_at: new Date().toISOString(),
        },
      }
    );
  } else if (input.session.authSource === "local") {
    await withAuthLock(async () => {
      const store = await readLocalAuthStore();
      const matched = store.users.find((u) => u.id === input.session.userId);
      if (matched) {
        matched.fullName = cleanName;
        matched.phone = cleanPhone;
        matched.updatedAt = new Date().toISOString();
        await writeLocalAuthStore(store);
      }
    });
  }

  return {
    ok: true,
    user: {
      id: input.session.userId,
      email: input.session.email,
      fullName: cleanName,
      phone: cleanPhone,
      avatarUrl: input.session.avatarUrl,
      authProvider: input.session.authProvider,
      authSource: input.session.authSource,
      role: "customer",
      visitorId: input.session.visitorId,
    },
  };
}
