import { NextRequest, NextResponse } from "next/server";
import { respondToCustomQuotation } from "@/lib/booking-store";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    const { id } = await context.params;
    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const quotationId = typeof body.quotationId === "string" ? body.quotationId.trim() : "";
    const rawDecision = typeof body.decision === "string" ? body.decision.trim().toLowerCase() : "";
    if (
      rawDecision !== "accept" &&
      rawDecision !== "request_changes" &&
      rawDecision !== "decline" &&
      rawDecision !== "reject"
    ) {
      return NextResponse.json(
        { error: "Decision must be accept, request_changes, or decline." },
        { status: 400 }
      );
    }

    if (!quotationId) {
      return NextResponse.json({ error: "Quotation ID is required." }, { status: 400 });
    }

    const result = await respondToCustomQuotation({
      requestId: id,
      quotationId,
      decision: rawDecision,
      changeMessage: typeof body.changeMessage === "string" ? body.changeMessage : undefined,
      visitorId: auth.visitorId,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { request: result.request, quotation: result.quotation },
      { status: 200 }
    );
  } catch (error) {
    console.error("POST /api/custom-trips/[id]/respond error:", error);
    return NextResponse.json({ error: "Unable to process quotation response." }, { status: 500 });
  }
}
