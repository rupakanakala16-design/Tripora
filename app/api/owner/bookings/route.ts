import { NextRequest, NextResponse } from "next/server";
import { listOwnerBookings, type OwnerBookingsFilter } from "@/lib/booking-store";
import { verifyOwnerSession } from "@/lib/owner-auth";

export async function GET(request: NextRequest) {
  if (!verifyOwnerSession(request)) {
    return NextResponse.json({ error: "Owner authentication required." }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const sortParam = searchParams.get("sort");
    const sort: OwnerBookingsFilter["sort"] =
      sortParam === "oldest" || sortParam === "travel_asc" || sortParam === "travel_desc"
        ? sortParam
        : "newest";

    const filters: OwnerBookingsFilter = {
      q: (searchParams.get("q") || "").slice(0, 120),
      destination: (searchParams.get("destination") || "").slice(0, 80),
      bookingType: (searchParams.get("bookingType") || "").slice(0, 40),
      bookingStatus: (searchParams.get("bookingStatus") || "").slice(0, 40),
      paymentStatus: (searchParams.get("paymentStatus") || "").slice(0, 40),
      sort,
    };

    const { bookings, source } = await listOwnerBookings(filters);
    return NextResponse.json(
      { bookings, total: bookings.length, source },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/owner/bookings error:", error);
    return NextResponse.json({ error: "Unable to load bookings." }, { status: 500 });
  }
}
