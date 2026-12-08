import { NextRequest, NextResponse } from "next/server";
import { sanitizeInternalRedirect } from "@/lib/auth-edge";
import {
  attachCustomerAuthCookies,
  loginCustomerWithEmail,
} from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const rememberMe = body.rememberMe !== false;
    const redirectTo = sanitizeInternalRedirect(
      typeof body.redirect === "string" ? body.redirect : "/",
      "/"
    );

    const result = await loginCustomerWithEmail({
      request,
      email,
      password,
      rememberMe,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const response = NextResponse.json(
      {
        authenticated: true,
        user: result.user,
        redirectTo,
      },
      { status: 200 }
    );

    return await attachCustomerAuthCookies({
      response,
      user: result.user,
      rememberMe,
      supabaseAccessToken: result.accessToken || null,
      supabaseRefreshToken: result.refreshToken || null,
      guestCookieToSet: result.guestCookieToSet,
    });
  } catch (error) {
    console.error("POST /api/auth/login error:", error);
    return NextResponse.json(
      { error: "Unable to sign in right now. Please try again." },
      { status: 500 }
    );
  }
}
