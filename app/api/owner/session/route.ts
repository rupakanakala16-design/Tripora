import { NextRequest, NextResponse } from "next/server";
import { isSupabaseCustomerAuthConfigured } from "@/lib/customer-auth";
import {
  clearOwnerSessionCookie,
  verifyOwnerSession,
} from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  const session = await verifyOwnerSession(request);
  const googleOAuthEnabled = isSupabaseCustomerAuthConfigured();

  return NextResponse.json(
    {
      authenticated: Boolean(session),
      user: session
        ? {
            id: session.userId,
            email: session.email,
            fullName: session.fullName,
            avatarUrl: session.avatarUrl,
            role: session.role,
          }
        : null,
      googleOAuthEnabled,
    },
    { status: 200 }
  );
}

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Passcode login has been disabled. Please sign in through the Owner Portal using your authorized Google account.",
    },
    { status: 410 }
  );
}

export async function DELETE() {
  const res = NextResponse.json(
    { authenticated: false, redirectTo: "/owner/login" },
    { status: 200 }
  );
  return clearOwnerSessionCookie(res);
}
