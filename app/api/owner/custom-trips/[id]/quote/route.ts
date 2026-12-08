import { NextRequest, NextResponse } from "next/server";
import type { CostBreakdownItem } from "@/lib/booking-types";
import { issueOwnerCustomQuotation } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const costBreakdown: CostBreakdownItem[] = Array.isArray(body.costBreakdown)
      ? body.costBreakdown
      : [];

    const action = body.action === "save_draft" ? "save_draft" : "send";

    const result = await issueOwnerCustomQuotation({
      requestId: id,
      action,
      title: typeof body.title === "string" ? body.title : undefined,
      travellersCount:
        body.travellersCount !== undefined ? Number(body.travellersCount) : undefined,
      taxRatePercent:
        body.taxRatePercent !== undefined ? Number(body.taxRatePercent) : undefined,
      costBreakdown,
      discountAmount: Number(body.discountAmount || 0),
      paymentTerms: typeof body.paymentTerms === "string" ? body.paymentTerms : undefined,
      ownerNotes: typeof body.ownerNotes === "string" ? body.ownerNotes : undefined,
      inclusions: Array.isArray(body.inclusions) ? body.inclusions : undefined,
      exclusions: Array.isArray(body.exclusions) ? body.exclusions : undefined,
      proposedItinerary: Array.isArray(body.proposedItinerary) ? body.proposedItinerary : undefined,
      optionalAddons: Array.isArray(body.optionalAddons) ? body.optionalAddons : undefined,
      validUntilDate: typeof body.validUntilDate === "string" ? body.validUntilDate : undefined,
      validDays: body.validDays !== undefined ? Number(body.validDays) : 14,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    return NextResponse.json(
      { request: result.request, quotation: result.quotation },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/owner/custom-trips/[id]/quote error:", error);
    return NextResponse.json({ error: "Unable to issue owner quotation." }, { status: 500 });
  }
}
