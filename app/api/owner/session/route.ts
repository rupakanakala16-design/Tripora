import { NextRequest, NextResponse } from "next/server";
import {
  attachOwnerSessionCookie,
  clearOwnerSessionCookie,
  isOwnerEnvPasscodeConfigured,
  verifyOwnerPasscode,
  verifyOwnerSession,
} from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  return NextResponse.json(
    {
      authenticated: verifyOwnerSession(request),
      envPasscodeConfigured: isOwnerEnvPasscodeConfigured(),
    },
    { status: 200 }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const passcode = typeof body?.passcode === "string" ? body.passcode : "";

    if (!verifyOwnerPasscode(passcode)) {
      return NextResponse.json(
        { error: "Invalid owner access passcode." },
        { status: 401 }
      );
    }

    const res = NextResponse.json({ authenticated: true }, { status: 200 });
    return attachOwnerSessionCookie(res);
  } catch (error) {
    console.error("POST /api/owner/session error:", error);
    return NextResponse.json({ error: "Unable to sign in to Owner Portal." }, { status: 500 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false }, { status: 200 });
  return clearOwnerSessionCookie(res);
}
