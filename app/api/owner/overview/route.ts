import { NextRequest, NextResponse } from "next/server";
import { getOwnerDashboardOverview } from "@/lib/booking-store";
import { ownerAuthFailureResponse, verifyOwnerSession } from "@/lib/owner-auth";

function toDisplayFirstName(fullName: string | undefined | null): string {
  const clean = (fullName || "").trim();
  if (!clean) return "Traveller";
  return clean.split(/\s+/)[0] || "Traveller";
}

export async function GET(request: NextRequest) {
  const ownerSession = await verifyOwnerSession(request);
  if (!ownerSession) {
    return ownerAuthFailureResponse(request);
  }

  try {
    const overview = await getOwnerDashboardOverview();

    // Strip unnecessary private customer fields from overview summary payload
    const sanitizedBookings = overview.recentBookings.map((b) => ({
      id: b.id,
      booking_reference: b.booking_reference,
      booking_type: b.booking_type,
      destination_id: b.destination_id,
      destination_name: b.destination_name,
      destination_image: b.destination_image,
      trip_title: b.trip_title,
      departure_date: b.departure_date,
      traveller_count: b.traveller_count,
      primary_contact: {
        fullName: toDisplayFirstName(b.primary_contact?.fullName),
        email: "",
        phone: "",
      },
      total_amount: b.total_amount,
      amount_paid: b.amount_paid,
      remaining_balance: b.remaining_balance,
      booking_status: b.booking_status,
      payment_status: b.payment_status,
      payment_plan: b.payment_plan,
      created_at: b.created_at,
    }));

    const sanitizedRequests = overview.recentCustomRequests.map((req) => ({
      id: req.id,
      request_reference: req.request_reference,
      destination_id: req.destination_id,
      destination_name: req.destination_name,
      destination_image: req.destination_image,
      title: req.title,
      preferred_start_date: req.preferred_start_date,
      preferred_end_date: req.preferred_end_date,
      travelers_count: req.travelers_count,
      status: req.status,
      owner_approved: req.owner_approved,
      created_at: req.created_at,
    }));

    return NextResponse.json(
      {
        metrics: overview.metrics,
        recentBookings: sanitizedBookings,
        recentCustomRequests: sanitizedRequests,
        recentDemoTransactions: overview.recentDemoTransactions,
        destinationsOverview: overview.destinationsOverview,
        source: overview.source,
        ownerUser: {
          email: ownerSession.email,
          fullName: ownerSession.fullName,
          avatarUrl: ownerSession.avatarUrl,
          role: ownerSession.role,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/owner/overview error:", error);
    return NextResponse.json(
      { error: "Unable to load owner dashboard metrics." },
      { status: 500 }
    );
  }
}
