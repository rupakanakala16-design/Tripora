import { NextRequest, NextResponse } from "next/server";
import { OAUTH_PKCE_COOKIE, sanitizeInternalRedirect } from "@/lib/auth-edge";
import { buildGoogleOAuthRedirect, resolveRequestOrigin } from "@/lib/customer-auth";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const redirectTo = sanitizeInternalRedirect(searchParams.get("redirect"), "/");
  const rememberMe = searchParams.get("remember") !== "0";

  const result = await buildGoogleOAuthRedirect({
    request,
    redirectTo,
    rememberMe,
  });

  if (!result.ok) {
    const errUrl = new URL("/login", resolveRequestOrigin(request));
    errUrl.searchParams.set("error", result.code);
    errUrl.searchParams.set("error_description", result.error);
    if (redirectTo !== "/") {
      errUrl.searchParams.set("redirect", redirectTo);
    }
    return NextResponse.redirect(errUrl);
  }

  const response = NextResponse.redirect(result.authorizeUrl);
  response.cookies.set(OAUTH_PKCE_COOKIE, result.pkceCookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 15, // 15 minutes
  });
  return response;
}
