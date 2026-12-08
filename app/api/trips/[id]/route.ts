import { NextRequest, NextResponse } from "next/server";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";
import { isValidUuid } from "@/lib/data-service";
import { isSupabaseWriteConfigured, supabaseRest } from "@/lib/supabase";

interface DeletedTripRow {
  id: string;
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to delete a trip." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const tripId = id.trim();
    if (!tripId || tripId.length > 128) {
      return NextResponse.json({ error: "Invalid trip ID." }, { status: 400 });
    }

    const visitorId = auth.visitorId;

    if (!isSupabaseWriteConfigured()) {
      return NextResponse.json(
        {
          deleted: true,
          id: tripId,
          storage: "local",
        },
        { status: 200 }
      );
    }

    if (!isValidUuid(tripId)) {
      return NextResponse.json(
        {
          deleted: true,
          id: tripId,
          storage: "local",
        },
        { status: 200 }
      );
    }

    const filter = `trips?id=eq.${encodeURIComponent(tripId)}&visitor_id=eq.${encodeURIComponent(visitorId)}`;

    const res = await supabaseRest<DeletedTripRow[]>(filter, {
      method: "DELETE",
      requireWriteKey: true,
      prefer: "return=representation",
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: res.error || "Unable to delete saved trip." },
        { status: res.status >= 400 ? res.status : 500 }
      );
    }

    if (!Array.isArray(res.data) || res.data.length === 0) {
      return NextResponse.json({ error: "Trip not found." }, { status: 404 });
    }

    return NextResponse.json(
      {
        deleted: true,
        id: tripId,
        storage: "supabase",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/trips/[id] error:", error);
    return NextResponse.json({ error: "Unable to delete trip." }, { status: 500 });
  }
}
