import { NextRequest, NextResponse } from "next/server";
import {
  getAuthenticatedCustomerSession,
  getCustomerProfile,
  updateCustomerProfile,
} from "@/lib/customer-auth";

export async function GET(request: NextRequest) {
  const session = await getAuthenticatedCustomerSession(request);
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  const user = await getCustomerProfile(session);
  return NextResponse.json({ user }, { status: 200 });
}

export async function PATCH(request: NextRequest) {
  const session = await getAuthenticatedCustomerSession(request);
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
  }

  if ("role" in body || "id" in body || "email" in body) {
    return NextResponse.json(
      { error: "Protected account fields cannot be changed from profile settings." },
      { status: 403 }
    );
  }

  const fullName = typeof body.fullName === "string" ? body.fullName : "";
  const phone = typeof body.phone === "string" ? body.phone : null;

  const updated = await updateCustomerProfile({
    session,
    fullName,
    phone,
  });

  if (!updated.ok) {
    return NextResponse.json({ error: updated.error }, { status: updated.status });
  }

  return NextResponse.json({ user: updated.user }, { status: 200 });
}
