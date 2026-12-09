import { NextRequest, NextResponse } from "next/server";
import { getDemoCheckoutSessionStatus } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to check payment session status." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const bookingId = (searchParams.get("bookingId") || "").trim();
    const txnid = (searchParams.get("txnid") || "").trim();
    const accessToken =
      searchParams.get("token") ||
      request.headers.get("x-booking-token") ||
      null;

    if (!bookingId || !txnid) {
      return NextResponse.json(
        { error: "bookingId and txnid are required." },
        { status: 400 }
      );
    }

    const result = await getDemoCheckoutSessionStatus({
      bookingId,
      txnid,
      visitorId: auth.visitorId,
      userId: auth.session.authSource === "supabase" ? auth.session.userId : null,
      accessToken,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("GET /api/payments/demo/session error:", error);
    return NextResponse.json(
      { error: "Unable to query demo checkout session status." },
      { status: 500 }
    );
  }
}
