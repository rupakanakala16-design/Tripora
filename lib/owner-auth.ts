import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const OWNER_SESSION_COOKIE = "tripora_owner_session";

function getOwnerCookieSecret(): string {
  const secret =
    process.env.OWNER_DASHBOARD_PASSCODE ||
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "";
  if (secret.trim().length >= 12) {
    return crypto.createHash("sha256").update(`owner-cookie:${secret.trim()}`).digest("hex");
  }
  return crypto
    .createHash("sha256")
    .update(`tripora-local-owner-secret:${process.cwd()}`)
    .digest("hex");
}

function hmacSign(payload: string): string {
  return crypto
    .createHmac("sha256", getOwnerCookieSecret())
    .update(payload)
    .digest("base64url");
}

export function isOwnerEnvPasscodeConfigured(): boolean {
  return Boolean((process.env.OWNER_DASHBOARD_PASSCODE || "").trim());
}

export function verifyOwnerPasscode(candidateRaw: string): boolean {
  const candidate = candidateRaw.trim();
  if (!candidate) return false;

  const configured = (process.env.OWNER_DASHBOARD_PASSCODE || "").trim();
  const expected = configured || "tripora-owner-studio";

  const candHash = crypto.createHash("sha256").update(candidate).digest();
  const expHash = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(candHash, expHash);
}

export function createOwnerSessionCookieValue(): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: "owner",
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12, // 12 hours
    }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${hmacSign(payload)}`;
}

export function verifyOwnerSession(request: NextRequest): boolean {
  const raw = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
  if (!raw) return false;

  const parts = raw.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = hmacSign(payload);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return (
      decoded &&
      decoded.role === "owner" &&
      typeof decoded.exp === "number" &&
      decoded.exp > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

export function attachOwnerSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set(OWNER_SESSION_COOKIE, createOwnerSessionCookieValue(), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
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
