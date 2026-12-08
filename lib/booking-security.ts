import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { AdditionalTraveller, PrimaryContact } from "./booking-types";

export const GUEST_SESSION_COOKIE = "tripora_guest_session";

function getSigningSecret(): string {
  const envSecret =
    process.env.BOOKING_ACCESS_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "";
  if (envSecret.trim().length >= 16) {
    return envSecret.trim();
  }
  // Stable dev-only fallback secret derived deterministically for local runs when env vars are unset
  return crypto.createHash("sha256").update(`tripora-local-dev-session:${process.cwd()}`).digest("hex");
}

function hmacSign(payload: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
}

export function createSignedGuestCookieValue(visitorId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ vid: visitorId, iat: Math.floor(Date.now() / 1000) }),
    "utf8"
  ).toString("base64url");
  const sig = hmacSign(payload);
  return `${payload}.${sig}`;
}

export function verifySignedGuestCookieValue(cookieVal: string | undefined): string | null {
  if (!cookieVal) return null;
  const parts = cookieVal.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = hmacSign(payload);
  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      decoded &&
      typeof decoded.vid === "string" &&
      /^[a-zA-Z0-9_-]{6,128}$/.test(decoded.vid)
    ) {
      return decoded.vid;
    }
    return null;
  } catch {
    return null;
  }
}

export function getOrIssueGuestSession(request: NextRequest): {
  visitorId: string;
  cookieValueToSet: string | null;
} {
  const existingCookie = request.cookies.get(GUEST_SESSION_COOKIE)?.value;
  const verified = verifySignedGuestCookieValue(existingCookie);
  if (verified) {
    return { visitorId: verified, cookieValueToSet: null };
  }

  const newVisitorId = `gst_${crypto.randomUUID()}`;
  return {
    visitorId: newVisitorId,
    cookieValueToSet: createSignedGuestCookieValue(newVisitorId),
  };
}

export function attachGuestSessionCookie(
  response: NextResponse,
  cookieValueToSet: string | null
): NextResponse {
  if (!cookieValueToSet) return response;
  response.cookies.set(GUEST_SESSION_COOKIE, cookieValueToSet, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 60, // 60 days
  });
  return response;
}

export function generateAccessToken(): { plainToken: string; tokenHash: string } {
  const plainToken = crypto.randomBytes(24).toString("base64url");
  const tokenHash = hashAccessToken(plainToken);
  return { plainToken, tokenHash };
}

export function hashAccessToken(plainToken: string): string {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(plainToken.trim())
    .digest("hex");
}

export function verifyAccessToken(plainToken: string | null | undefined, expectedHash: string): boolean {
  if (!plainToken || !expectedHash) return false;
  const candidate = hashAccessToken(plainToken);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function generateBookingReference(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TRP-${year}-${suffix}`;
}

export function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateTravellerPayload(input: {
  primaryContact?: unknown;
  travellerCount?: unknown;
  additionalTravellers?: unknown;
  bookingNotes?: unknown;
}):
  | {
      ok: true;
      primaryContact: PrimaryContact;
      travellerCount: number;
      additionalTravellers: AdditionalTraveller[];
      bookingNotes: string;
    }
  | { ok: false; error: string } {
  const rawContact =
    input.primaryContact && typeof input.primaryContact === "object"
      ? (input.primaryContact as Record<string, unknown>)
      : null;

  if (!rawContact) {
    return { ok: false, error: "Primary traveller details are required." };
  }

  const fullName = sanitizeText(rawContact.fullName, 120);
  const email = sanitizeText(rawContact.email, 160).toLowerCase();
  const phone = sanitizeText(rawContact.phone, 24);

  if (fullName.length < 2) {
    return { ok: false, error: "Primary traveller full name must be at least 2 characters." };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }

  const digitsOnly = phone.replace(/[^0-9]/g, "");
  if (digitsOnly.length < 8 || digitsOnly.length > 15) {
    return { ok: false, error: "Please enter a valid contact phone number (8 to 15 digits)." };
  }

  const count = Number(input.travellerCount);
  if (!Number.isInteger(count) || count < 1 || count > 16) {
    return { ok: false, error: "Traveller count must be between 1 and 16." };
  }

  const rawAdditional = Array.isArray(input.additionalTravellers)
    ? input.additionalTravellers
    : [];

  const additionalTravellers: AdditionalTraveller[] = [];
  if (count > 1) {
    for (let i = 0; i < count - 1; i++) {
      const item = rawAdditional[i];
      const name =
        item && typeof item === "object" && "fullName" in item
          ? sanitizeText((item as { fullName: unknown }).fullName, 120)
          : typeof item === "string"
            ? sanitizeText(item, 120)
            : "";

      if (name.length < 2) {
        return {
          ok: false,
          error: `Please provide the full name for additional traveller #${i + 2}.`,
        };
      }
      additionalTravellers.push({ fullName: name });
    }
  }

  const bookingNotes = sanitizeText(input.bookingNotes, 800);

  return {
    ok: true,
    primaryContact: { fullName, email, phone },
    travellerCount: count,
    additionalTravellers,
    bookingNotes,
  };
}
