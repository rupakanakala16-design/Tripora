import { NextRequest, NextResponse } from "next/server";
import {
  OAUTH_PKCE_COOKIE,
  sanitizeInternalRedirect,
  sanitizeOwnerRedirect,
} from "@/lib/auth-edge";
import {
  attachCustomerAuthCookies,
  exchangeSupabasePkceCode,
  resolveRequestOrigin,
  verifyOAuthPkceCookie,
} from "@/lib/customer-auth";
import { attachOwnerSessionCookie } from "@/lib/owner-auth";

function redirectToLoginWithError(
  request: NextRequest,
  errorCode: string,
  description: string,
  nextPath: string,
  portal: "customer" | "owner"
): NextResponse {
  const loginPath = portal === "owner" ? "/owner/login" : "/login";
  const defaultDest = portal === "owner" ? "/owner" : "/";
  const loginUrl = new URL(loginPath, resolveRequestOrigin(request));
  loginUrl.searchParams.set("error", errorCode);
  loginUrl.searchParams.set("error_description", description);
  if (nextPath && nextPath !== defaultDest) {
    loginUrl.searchParams.set("redirect", nextPath);
  }
  const response = NextResponse.redirect(loginUrl);
  response.cookies.set(OAUTH_PKCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const pkceState = verifyOAuthPkceCookie(request);
  const portal: "customer" | "owner" = pkceState?.portal === "owner" ? "owner" : "customer";
  const fallbackNext =
    portal === "owner"
      ? sanitizeOwnerRedirect(
          pkceState?.next || searchParams.get("next") || searchParams.get("redirect"),
          "/owner"
        )
      : sanitizeInternalRedirect(
          pkceState?.next || searchParams.get("next") || searchParams.get("redirect"),
          "/"
        );

  const oauthError = searchParams.get("error");
  const oauthErrorDescription = searchParams.get("error_description");
  if (oauthError) {
    const friendly =
      oauthError === "access_denied"
        ? "Google sign-in was cancelled before completion. You can try again anytime."
        : oauthErrorDescription || "Google authentication failed.";
    return redirectToLoginWithError(request, oauthError, friendly, fallbackNext, portal);
  }

  const code = searchParams.get("code");
  if (!code || !pkceState) {
    return redirectToLoginWithError(
      request,
      "invalid_oauth_callback",
      "Your Google sign-in session expired or could not be verified. Please try again.",
      fallbackNext,
      portal
    );
  }

  const exchange = await exchangeSupabasePkceCode({
    request,
    code,
    verifier: pkceState.verifier,
    portal,
  });

  if (!exchange.ok) {
    return redirectToLoginWithError(
      request,
      exchange.code || "oauth_exchange_failed",
      exchange.error,
      fallbackNext,
      portal
    );
  }

  const targetUrl = new URL(fallbackNext, resolveRequestOrigin(request));
  const response = NextResponse.redirect(targetUrl);

  response.cookies.set(OAUTH_PKCE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });

  if (exchange.portal === "owner") {
    return await attachOwnerSessionCookie(response, exchange.ownerUser);
  }

  return await attachCustomerAuthCookies({
    response,
    user: exchange.user,
    rememberMe: pkceState.rememberMe,
    supabaseAccessToken: exchange.accessToken,
    supabaseRefreshToken: exchange.refreshToken,
    guestCookieToSet: exchange.guestCookieToSet,
  });
}
