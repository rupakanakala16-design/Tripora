import { NextRequest, NextResponse } from "next/server";
import {
  CUSTOMER_AUTH_COOKIE,
  sanitizeInternalRedirect,
  verifyCustomerSessionCookie,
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

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  // Never intercept Next internals, APIs, static media/images, OAuth callback, mobile simulator, or owner portal
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    pathname.startsWith("/owner") ||
    pathname.startsWith("/auth/callback") ||
    pathname.startsWith("/demo-simulator") ||
    pathname.startsWith("/images") ||
    pathname.startsWith("/destinations") ||
    pathname === "/favicon.ico" ||
    /\.[a-zA-Z0-9]+$/.test(pathname)
  ) {
    return NextResponse.next();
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
      return NextResponse.redirect(new URL(target, request.url));
    }
    return NextResponse.next();
  }

  // Dedicated login gate for Tripora homepage & protected customer pages
  if (isProtectedCustomerPath(pathname) && !session) {
    const loginUrl = new URL("/login", request.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("redirect", `${pathname}${search || ""}`);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
