import { NextRequest, NextResponse } from "next/server";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";
import {
  getDestinationById,
  isValidSlugId,
  isValidUuid,
  listDestinations,
} from "@/lib/data-service";
import { isSupabaseWriteConfigured, supabaseRest } from "@/lib/supabase";
import type { FavoriteRecord } from "@/lib/types";

interface DbFavoriteRow {
  id: string;
  visitor_id: string;
  destination_id: string;
  created_at: string;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to load favorites." },
        { status: 401 }
      );
    }
    const visitorId = auth.visitorId;

    if (!isSupabaseWriteConfigured()) {
      return NextResponse.json(
        {
          favorites: [],
          storage: "local",
          configured: false,
        },
        { status: 200 }
      );
    }

    const [favRes, destData] = await Promise.all([
      supabaseRest<DbFavoriteRow[]>(
        `favorites?visitor_id=eq.${encodeURIComponent(visitorId)}&select=id,visitor_id,destination_id,created_at&order=created_at.desc`,
        { requireWriteKey: true }
      ),
      listDestinations(),
    ]);

    if (!favRes.ok || !Array.isArray(favRes.data)) {
      return NextResponse.json(
        {
          favorites: [],
          storage: "local",
          configured: false,
          warning: favRes.error || "Supabase favorites unavailable; using local fallback.",
        },
        { status: 200 }
      );
    }

    const destById = new Map(destData.destinations.map((d) => [d.id, d]));
    const favorites: FavoriteRecord[] = favRes.data.map((row) => ({
      ...row,
      destination: destById.get(row.destination_id),
    }));

    return NextResponse.json(
      {
        favorites,
        storage: "supabase",
        configured: true,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/favorites error:", error);
    return NextResponse.json({ error: "Unable to load favorites." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to save favorites." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const visitorId = auth.visitorId;
    const destinationId =
      typeof body.destinationId === "string" ? body.destinationId.trim() : "";

    if (!isValidSlugId(destinationId)) {
      return NextResponse.json({ error: "Valid destinationId is required." }, { status: 400 });
    }

    const { destination } = await getDestinationById(destinationId);
    if (!destination) {
      return NextResponse.json({ error: "Destination not found." }, { status: 404 });
    }

    const fallbackRecord: FavoriteRecord = {
      id: `local_fav_${destination.id}`,
      visitor_id: visitorId,
      destination_id: destination.id,
      created_at: new Date().toISOString(),
      destination,
    };

    if (!isSupabaseWriteConfigured()) {
      return NextResponse.json(
        {
          favorite: fallbackRecord,
          saveStatus: {
            saved: true,
            storage: "local",
            message: "Saved locally (cloud database not configured).",
          },
        },
        { status: 201 }
      );
    }

    const res = await supabaseRest<DbFavoriteRow[]>(
      "favorites?on_conflict=visitor_id,destination_id",
      {
        method: "POST",
        requireWriteKey: true,
        prefer: "resolution=merge-duplicates,return=representation",
        body: {
          visitor_id: visitorId,
          user_id:
            auth.session.authSource === "supabase" && isValidUuid(auth.session.userId)
              ? auth.session.userId
              : null,
          destination_id: destination.id,
        },
      }
    );

    if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) {
      return NextResponse.json(
        {
          favorite: fallbackRecord,
          saveStatus: {
            saved: true,
            storage: "local",
            message: "Saved locally (Supabase sync unavailable).",
          },
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      {
        favorite: {
          ...res.data[0],
          destination,
        },
        saveStatus: {
          saved: true,
          storage: "supabase",
          message: "Saved to your cloud favorites.",
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/favorites error:", error);
    return NextResponse.json({ error: "Unable to save favorite." }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to update favorites." },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const visitorId = auth.visitorId;
    let destinationId = (searchParams.get("destinationId") || "").trim();

    if (!destinationId) {
      const body = await request.json().catch(() => null);
      if (body && typeof body === "object" && typeof body.destinationId === "string") {
        destinationId = body.destinationId.trim();
      }
    }

    if (!isValidSlugId(destinationId)) {
      return NextResponse.json(
        { error: "Valid destinationId is required." },
        { status: 400 }
      );
    }

    if (!isSupabaseWriteConfigured()) {
      return NextResponse.json(
        {
          removed: true,
          destinationId,
          storage: "local",
        },
        { status: 200 }
      );
    }

    const res = await supabaseRest<DbFavoriteRow[]>(
      `favorites?visitor_id=eq.${encodeURIComponent(visitorId)}&destination_id=eq.${encodeURIComponent(destinationId)}`,
      {
        method: "DELETE",
        requireWriteKey: true,
        prefer: "return=representation",
      }
    );

    return NextResponse.json(
      {
        removed: true,
        destinationId,
        storage: res.ok ? "supabase" : "local",
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("DELETE /api/favorites error:", error);
    return NextResponse.json({ error: "Unable to remove favorite." }, { status: 500 });
  }
}
