import { NextRequest, NextResponse } from "next/server";
import {
  CUSTOMER_AUTH_COOKIE,
  OWNER_SESSION_COOKIE,
  sanitizeInternalRedirect,
  sanitizeOwnerRedirect,
  verifyCustomerSessionCookie,
  verifyOwnerSessionCookie,
} from "@/lib/auth-edge";

const PROTECTED_CUSTOMER_PREFIXES = [
  "/profile",
  "/bookings",
  "/trips",
  "/custom-trips",
];

function isProtectedCustomerPath(pathname: string): boolean {
  if (pathname === "/") return true;
  return PROTECTED_CUSTOMER_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function generateCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function buildContentSecurityPolicy(request: NextRequest, nonce: string): string {
  const isDev = process.env.NODE_ENV === "development";
  const isHttps =
    Boolean(process.env.VERCEL || process.env.VERCEL_ENV) ||
    request.nextUrl.protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https";

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.supabase.co https://*.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src 'self' https://*.supabase.co https://accounts.google.com${isDev ? " ws://localhost:* ws://127.0.0.1:*" : ""}`,
    "media-src 'self' blob:",
    "worker-src 'self' blob:",
    "form-action 'self' https://accounts.google.com https://*.supabase.co",
    ...(isHttps ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}

function nextWithCsp(requestHeaders: Headers, csp: string): NextResponse {
  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

function redirectWithCsp(url: URL, csp: string): NextResponse {
  const response = NextResponse.redirect(url);
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Never intercept Next internals, APIs, or OAuth callback handlers (APIs/auth callback receive static fallback CSP via next.config.ts)
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/auth/callback")
  ) {
    return NextResponse.next();
  }

  const nonce = generateCspNonce();
  const csp = buildContentSecurityPolicy(request, nonce);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  // Public simulator, static media folders, and dotted paths (including nonexistent .html/.php 404s)
  // bypass login gating while still receiving x-nonce + enforced Content-Security-Policy.
  if (
    pathname.startsWith("/demo-simulator") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/destinations") ||
    pathname.startsWith("/frames") ||
    pathname.startsWith("/taj-frames") ||
    pathname.startsWith("/videos") ||
    pathname === "/favicon.ico" ||
    /\.[a-zA-Z0-9]+$/.test(pathname)
  ) {
    return nextWithCsp(requestHeaders, csp);
  }

  // Dedicated Owner Portal gate (strictly separate from Customer session)
  if (pathname === "/owner" || pathname.startsWith("/owner/")) {
    const rawOwner = request.cookies.get(OWNER_SESSION_COOKIE)?.value;
    const ownerSession = await verifyOwnerSessionCookie(rawOwner);

    if (pathname === "/owner/login") {
      if (ownerSession) {
        const target = sanitizeOwnerRedirect(
          request.nextUrl.searchParams.get("redirect"),
          "/owner"
        );
        return redirectWithCsp(new URL(target, request.url), csp);
      }
      return nextWithCsp(requestHeaders, csp);
    }

    if (!ownerSession) {
      const ownerLoginUrl = new URL("/owner/login", request.url);
      if (pathname !== "/owner") {
        ownerLoginUrl.searchParams.set("redirect", `${pathname}${search || ""}`);
      }
      return redirectWithCsp(ownerLoginUrl, csp);
    }

    return nextWithCsp(requestHeaders, csp);
  }

  const rawSession = request.cookies.get(CUSTOMER_AUTH_COOKIE)?.value;
  const session = await verifyCustomerSessionCookie(rawSession);

  // Logged-in customers visiting /login are routed straight back to destination or homepage
  if (pathname === "/login") {
    if (session) {
      const target = sanitizeInternalRedirect(
        request.nextUrl.searchParams.get("redirect"),
        "/"
      );
      return redirectWithCsp(new URL(target, request.url), csp);
    }
    return nextWithCsp(requestHeaders, csp);
  }

  // Dedicated login gate for Tripora homepage & protected customer pages
  if (isProtectedCustomerPath(pathname) && !session) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("redirect", `${pathname}${search || ""}`);
    }
    return redirectWithCsp(loginUrl, csp);
  }

  return nextWithCsp(requestHeaders, csp);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
