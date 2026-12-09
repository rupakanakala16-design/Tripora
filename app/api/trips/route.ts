import { NextRequest, NextResponse } from "next/server";
import { resolveAuthenticatedVisitor } from "@/lib/customer-auth";
import {
  getDestinationById,
  isValidSlugId,
  isValidUuid,
  listDestinations,
} from "@/lib/data-service";
import { defaultItineraryGenerator } from "@/lib/itinerary";
import { isSupabaseWriteConfigured, supabaseRest } from "@/lib/supabase";
import type { SaveStatus, TripItinerary, TripRecord } from "@/lib/types";

interface DbTripRow {
  id: string;
  visitor_id: string;
  destination_id: string;
  travel_mood: string;
  itinerary: TripItinerary;
  created_at: string;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to view saved trips." },
        { status: 401 }
      );
    }
    const visitorId = auth.visitorId;

    if (!isSupabaseWriteConfigured()) {
      return NextResponse.json(
        {
          trips: [],
          storage: "local",
          configured: false,
        },
        { status: 200 }
      );
    }

    const [tripsRes, destData] = await Promise.all([
      supabaseRest<DbTripRow[]>(
        `trips?visitor_id=eq.${encodeURIComponent(visitorId)}&select=id,visitor_id,destination_id,travel_mood,itinerary,created_at&order=created_at.desc`,
        { requireWriteKey: true }
      ),
      listDestinations(),
    ]);

    if (!tripsRes.ok || !Array.isArray(tripsRes.data)) {
      return NextResponse.json(
        {
          trips: [],
          storage: "local",
          configured: false,
          warning: tripsRes.error || "Supabase trips unavailable; using local fallback.",
        },
        { status: 200 }
      );
    }

    const destById = new Map(destData.destinations.map((d) => [d.id, d]));
    const trips: TripRecord[] = tripsRes.data.map((row) => ({
      ...row,
      destination: destById.get(row.destination_id),
    }));

    return NextResponse.json(
      {
        trips,
        storage: "supabase",
        configured: true,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("GET /api/trips error:", error);
    return NextResponse.json({ error: "Unable to load saved trips." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await resolveAuthenticatedVisitor(request);
    if (!auth) {
      return NextResponse.json(
        { error: "Authentication required to create trips." },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 });
    }

    const destinationId =
      typeof body.destinationId === "string" ? body.destinationId.trim() : "";
    const visitorId = auth.visitorId;
    const travelMoodRaw =
      typeof body.travelMood === "string" ? body.travelMood.trim() : "";

    if (!isValidSlugId(destinationId)) {
      return NextResponse.json(
        { error: "A valid destinationId is required." },
        { status: 400 }
      );
    }

    if (travelMoodRaw.length > 300) {
      return NextResponse.json(
        { error: "Travel mood must be 300 characters or fewer." },
        { status: 400 }
      );
    }

    const { destination } = await getDestinationById(destinationId);
    if (!destination) {
      return NextResponse.json(
        { error: "Selected destination was not found." },
        { status: 404 }
      );
    }

    const travelMood = travelMoodRaw || "Cinematic Sunset & Cultural Discovery";
    const itinerary = await defaultItineraryGenerator.generate({
      destination,
      travelMood,
    });

    const localTrip: TripRecord = {
      id:
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `trip_${Date.now()}`,
      visitor_id: visitorId,
      destination_id: destination.id,
      travel_mood: travelMood,
      itinerary,
      created_at: new Date().toISOString(),
      destination,
    };

    if (!isSupabaseWriteConfigured()) {
      const saveStatus: SaveStatus = {
        saved: true,
        storage: "local",
        message: "Itinerary generated & saved locally (Supabase not configured).",
      };
      return NextResponse.json(
        {
          destination,
          itinerary,
          trip: localTrip,
          saveStatus,
        },
        { status: 201 }
      );
    }

    const insertRes = await supabaseRest<DbTripRow[]>("trips", {
      method: "POST",
      requireWriteKey: true,
      prefer: "return=representation",
      body: {
        visitor_id: visitorId,
        user_id:
          auth.session.authSource === "supabase" && isValidUuid(auth.session.userId)
            ? auth.session.userId
            : null,
        destination_id: destination.id,
        travel_mood: travelMood,
        itinerary,
      },
    });

    if (!insertRes.ok || !Array.isArray(insertRes.data) || insertRes.data.length === 0) {
      const saveStatus: SaveStatus = {
        saved: true,
        storage: "local",
        message: "Itinerary generated & saved locally (Supabase sync unavailable).",
      };
      return NextResponse.json(
        {
          destination,
          itinerary,
          trip: localTrip,
          saveStatus,
        },
        { status: 201 }
      );
    }

    const savedRow = insertRes.data[0];
    const saveStatus: SaveStatus = {
      saved: true,
      storage: "supabase",
      message: "Itinerary generated and saved to Supabase.",
    };

    return NextResponse.json(
      {
        destination,
        itinerary,
        trip: {
          ...savedRow,
          destination,
        },
        saveStatus,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("POST /api/trips error:", error);
    return NextResponse.json(
      { error: "Unable to create trip itinerary." },
      { status: 500 }
    );
  }
}
