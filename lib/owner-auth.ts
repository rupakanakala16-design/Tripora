import { NextResponse, type NextRequest } from "next/server";
import {
  CUSTOMER_AUTH_COOKIE,
  OWNER_SESSION_COOKIE,
  signOwnerSessionCookie,
  verifyCustomerSessionCookie,
  verifyOwnerSessionCookie,
  type OwnerSessionPayload,
} from "./auth-edge";
import { isSupabaseWriteConfigured, supabaseRest } from "./supabase";

export { OWNER_SESSION_COOKIE, type OwnerSessionPayload };

interface DbOwnerProfileRow {
  id: string;
  email: string | null;
  full_name: string | null;
  avatar_url: string | null;
  role: string | null;
}

export async function getAuthorizedOwnerProfileById(userId: string): Promise<{
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: "owner" | "admin";
} | null> {
  if (!userId || !isSupabaseWriteConfigured()) {
    return null;
  }

  const res = await supabaseRest<DbOwnerProfileRow[]>(
    `profiles?id=eq.${encodeURIComponent(userId)}&select=id,email,full_name,avatar_url,role`,
    { requireWriteKey: true }
  );

  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
    return null;
  }

  const row = res.data[0];
  if (row.role !== "owner" && row.role !== "admin") {
    return null;
  }

  const email = (row.email || "").trim().toLowerCase();
  if (!email) {
    return null;
  }

  return {
    id: row.id,
    email,
    fullName: (row.full_name || email.split("@")[0] || "Owner").trim(),
    avatarUrl: row.avatar_url || null,
    role: row.role,
  };
}

/**
 * Verifies BOTH the signed tripora_owner_session cookie AND live Supabase public.profiles.role.
 * Never trusts client-supplied role fields or customer session cookies.
 */
export async function verifyOwnerSession(
  request: NextRequest
): Promise<OwnerSessionPayload | null> {
  const raw = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
  const parsed = await verifyOwnerSessionCookie(raw);
  if (!parsed) return null;

  const dbProfile = await getAuthorizedOwnerProfileById(parsed.userId);
  if (!dbProfile) {
    return null;
  }

  return {
    userId: dbProfile.id,
    email: dbProfile.email,
    fullName: dbProfile.fullName,
    avatarUrl: dbProfile.avatarUrl,
    authProvider: "google",
    role: dbProfile.role,
    iat: parsed.iat,
    exp: parsed.exp,
  };
}

export async function ownerAuthFailureResponse(request: NextRequest): Promise<NextResponse> {
  const rawCustomerCookie = request.cookies.get(CUSTOMER_AUTH_COOKIE)?.value;
  const customerSession = await verifyCustomerSessionCookie(rawCustomerCookie);
  if (customerSession) {
    return NextResponse.json(
      { error: "Customer accounts are not authorized to access Owner APIs." },
      { status: 403 }
    );
  }
  return NextResponse.json(
    { error: "Owner authentication required." },
    { status: 401 }
  );
}

export async function attachOwnerSessionCookie(
  response: NextResponse,
  owner: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl: string | null;
    role: "owner" | "admin";
  }
): Promise<NextResponse> {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSeconds = 60 * 60 * 12; // 12 hours
  const signed = await signOwnerSessionCookie({
    userId: owner.id,
    email: owner.email,
    fullName: owner.fullName,
    avatarUrl: owner.avatarUrl,
    authProvider: "google",
    role: owner.role,
    iat: nowSec,
    exp: nowSec + ttlSeconds,
  });

  response.cookies.set(OWNER_SESSION_COOKIE, signed, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: ttlSeconds,
  });
  return response;
}

export function clearOwnerSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(OWNER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
