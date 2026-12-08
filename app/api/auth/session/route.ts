import { NextRequest, NextResponse } from "next/server";
import { SUPABASE_ACCESS_COOKIE, SUPABASE_REFRESH_COOKIE } from "@/lib/auth-edge";
import {
  clearCustomerAuthCookies,
  getAuthenticatedCustomerSession,
  getCustomerProfile,
  isSupabaseCustomerAuthConfigured,
  validateOrRefreshSupabaseSession,
} from "@/lib/customer-auth";

export async function GET(request: NextRequest) {
  const supabaseAuthConfigured = isSupabaseCustomerAuthConfigured();
  const session = await getAuthenticatedCustomerSession(request);

  if (!session) {
    return NextResponse.json(
      {
        authenticated: false,
        user: null,
        supabaseAuthConfigured,
        googleOAuthEnabled: supabaseAuthConfigured,
      },
      { status: 200 }
    );
  }

  const refreshState = await validateOrRefreshSupabaseSession(request, session);
  if (!refreshState.valid) {
    const expiredRes = NextResponse.json(
      {
        authenticated: false,
        user: null,
        supabaseAuthConfigured,
        googleOAuthEnabled: supabaseAuthConfigured,
      },
      { status: 200 }
    );
    return clearCustomerAuthCookies(expiredRes);
  }

  const profile = await getCustomerProfile(session);
  const response = NextResponse.json(
    {
      authenticated: true,
      user: profile,
      supabaseAuthConfigured,
      googleOAuthEnabled: supabaseAuthConfigured,
    },
    { status: 200 }
  );

  if (refreshState.refreshedAccessToken) {
    const ttlSeconds = session.rememberMe ? 60 * 60 * 24 * 30 : 60 * 60 * 24;
    const cookieOpts = {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      path: "/",
      ...(session.rememberMe ? { maxAge: ttlSeconds } : {}),
    };
    response.cookies.set(SUPABASE_ACCESS_COOKIE, refreshState.refreshedAccessToken, cookieOpts);
    if (refreshState.refreshedRefreshToken) {
      response.cookies.set(
        SUPABASE_REFRESH_COOKIE,
        refreshState.refreshedRefreshToken,
        cookieOpts
      );
    }
  }

  return response;
}
