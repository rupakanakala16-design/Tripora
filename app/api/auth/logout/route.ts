import { NextRequest, NextResponse } from "next/server";
import {
  clearCustomerAuthCookies,
  revokeSupabaseSessionIfPresent,
} from "@/lib/customer-auth";

export async function POST(request: NextRequest) {
  await revokeSupabaseSessionIfPresent(request);
  const response = NextResponse.json(
    { ok: true, redirectTo: "/login" },
    { status: 200 }
  );
  return clearCustomerAuthCookies(response);
}
