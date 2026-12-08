import { NextRequest, NextResponse } from "next/server";
import { sanitizeInternalRedirect } from "@/lib/auth-edge";
import {
  attachCustomerAuthCookies,
  signupCustomerWithEmail,
} from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const fullName = typeof body.fullName === "string" ? body.fullName : "";
    const email = typeof body.email === "string" ? body.email : "";
    const password = typeof body.password === "string" ? body.password : "";
    const phone = typeof body.phone === "string" ? body.phone : undefined;
    const rememberMe = body.rememberMe !== false;
    const redirectTo = sanitizeInternalRedirect(
      typeof body.redirect === "string" ? body.redirect : "/",
      "/"
    );

    // Reject any attempt to send role or privilege fields from client
    if ("role" in body || "isAdmin" in body || "isOwner" in body) {
      return NextResponse.json(
        { error: "Account privileges cannot be assigned by the client." },
        { status: 403 }
      );
    }

    const result = await signupCustomerWithEmail({
      request,
      fullName,
      email,
      password,
      phone,
      rememberMe,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    if (result.requiresEmailVerification || !result.user) {
      return NextResponse.json(
        {
          authenticated: false,
          requiresEmailVerification: true,
          message: result.message,
        },
        { status: 201 }
      );
    }

    const response = NextResponse.json(
      {
        authenticated: true,
        requiresEmailVerification: false,
        message: result.message,
        user: result.user,
        redirectTo,
      },
      { status: 201 }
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
    console.error("POST /api/auth/signup error:", error);
    return NextResponse.json(
      { error: "Unable to create your account right now." },
      { status: 500 }
    );
  }
}
