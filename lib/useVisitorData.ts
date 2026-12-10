"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { findLocalDestinationById } from "./destinations";
import type { FavoriteRecord, SaveStatus, TripItinerary, TripRecord } from "./types";
import {
  getLocalFavorites,
  getLocalTrips,
  getOrCreateVisitorId,
  saveLocalFavorites,
  saveLocalTrips,
} from "./visitor";

const SYNC_EVENT = "tripora:visitor-data-updated";

export function useVisitorData(options: { enabled?: boolean } = {}) {
  const enabled = options.enabled !== false;
  const [visitorId, setVisitorId] = useState<string>("");
  const [favorites, setFavorites] = useState<FavoriteRecord[]>([]);
  const [trips, setTrips] = useState<TripRecord[]>([]);
  const [loadingFavorites, setLoadingFavorites] = useState<boolean>(enabled);
  const [loadingTrips, setLoadingTrips] = useState<boolean>(enabled);
  const [storageMode, setStorageMode] = useState<"supabase" | "local">("local");

  const favoritesRef = useRef<FavoriteRecord[]>([]);
  const tripsRef = useRef<TripRecord[]>([]);

  const applyFavorites = useCallback((next: FavoriteRecord[], broadcast = false) => {
    favoritesRef.current = next;
    saveLocalFavorites(next);
    setFavorites(next);
    if (broadcast) {
      window.dispatchEvent(new Event(SYNC_EVENT));
    }
  }, []);

  const applyTrips = useCallback((next: TripRecord[], broadcast = false) => {
    tripsRef.current = next;
    saveLocalTrips(next);
    setTrips(next);
    if (broadcast) {
      window.dispatchEvent(new Event(SYNC_EVENT));
    }
  }, []);

  const hydrateFromLocal = useCallback(() => {
    const localFavs = getLocalFavorites().map((fav) => ({
      ...fav,
      destination: fav.destination || findLocalDestinationById(fav.destination_id) || undefined,
    }));
    const localTrips = getLocalTrips().map((trip) => ({
      ...trip,
      destination: trip.destination || findLocalDestinationById(trip.destination_id) || undefined,
    }));
    favoritesRef.current = localFavs;
    tripsRef.current = localTrips;
    setFavorites(localFavs);
    setTrips(localTrips);
  }, []);

  const refreshData = useCallback(
    async (vid: string) => {
      if (!vid) return;

      try {
        const [favRes, tripRes] = await Promise.all([
          fetch(`/api/favorites?visitorId=${encodeURIComponent(vid)}`, { cache: "no-store" }),
          fetch(`/api/trips?visitorId=${encodeURIComponent(vid)}`, { cache: "no-store" }),
        ]);

        if (favRes.ok) {
          const favJson = await favRes.json();
          if (favJson.storage === "supabase" && Array.isArray(favJson.favorites)) {
            setStorageMode("supabase");
            applyFavorites(favJson.favorites);
          }
        }

        if (tripRes.ok) {
          const tripJson = await tripRes.json();
          if (tripJson.storage === "supabase" && Array.isArray(tripJson.trips)) {
            setStorageMode("supabase");
            applyTrips(tripJson.trips);
          }
        }
      } catch {
        // Keep localStorage cache on transient network errors
      } finally {
        setLoadingFavorites(false);
        setLoadingTrips(false);
      }
    },
    [applyFavorites, applyTrips]
  );

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      const vid = getOrCreateVisitorId();
      setVisitorId(vid);
      hydrateFromLocal();
      await refreshData(vid);
    };
    void init();

    const onSync = () => {
      hydrateFromLocal();
    };
    window.addEventListener(SYNC_EVENT, onSync);
    return () => {
      active = false;
      window.removeEventListener(SYNC_EVENT, onSync);
    };
  }, [enabled, hydrateFromLocal, refreshData]);

  const isFavorite = useCallback(
    (destinationId: string) => favorites.some((f) => f.destination_id === destinationId),
    [favorites]
  );

  const toggleFavorite = useCallback(
    async (destinationId: string): Promise<{ saved: boolean; error?: string }> => {
      const vid = visitorId || getOrCreateVisitorId();
      const currentList = favoritesRef.current;
      const currentlySaved = currentList.some((f) => f.destination_id === destinationId);

      if (currentlySaved) {
        const updated = currentList.filter((f) => f.destination_id !== destinationId);
        applyFavorites(updated, true);

        try {
          const res = await fetch(
            `/api/favorites?visitorId=${encodeURIComponent(vid)}&destinationId=${encodeURIComponent(destinationId)}`,
            { method: "DELETE" }
          );
          if (!res.ok) {
            return { saved: false, error: "Removed locally; cloud sync failed." };
          }
        } catch {
          return { saved: false, error: "Removed locally; offline." };
        }
        return { saved: false };
      }

      const optimistic: FavoriteRecord = {
        id: `local_fav_${destinationId}`,
        visitor_id: vid,
        destination_id: destinationId,
        created_at: new Date().toISOString(),
        destination: findLocalDestinationById(destinationId) || undefined,
      };
      applyFavorites(
        [optimistic, ...currentList.filter((f) => f.destination_id !== destinationId)],
        true
      );

      try {
        const res = await fetch("/api/favorites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visitorId: vid, destinationId }),
        });

        if (res.ok) {
          const json = await res.json();
          if (json.favorite) {
            const favRecord = json.favorite as FavoriteRecord;
            applyFavorites(
              [favRecord, ...favoritesRef.current.filter((f) => f.destination_id !== destinationId)],
              true
            );
            if (json.saveStatus?.storage === "supabase") {
              setStorageMode("supabase");
            }
          }
        }
      } catch {
        return { saved: true, error: "Saved locally; cloud sync unavailable." };
      }

      return { saved: true };
    },
    [applyFavorites, visitorId]
  );

  const createTrip = useCallback(
    async (
      destinationId: string,
      travelMood: string
    ): Promise<{
      trip?: TripRecord;
      itinerary?: TripItinerary;
      saveStatus?: SaveStatus;
      error?: string;
    }> => {
      const vid = visitorId || getOrCreateVisitorId();
      try {
        const res = await fetch("/api/trips", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            destinationId,
            travelMood,
            visitorId: vid,
          }),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          return { error: json.error || "Unable to generate itinerary." };
        }

        const createdTrip = json.trip as TripRecord;
        applyTrips(
          [createdTrip, ...tripsRef.current.filter((t) => t.id !== createdTrip.id)],
          true
        );
        if (json.saveStatus?.storage === "supabase") {
          setStorageMode("supabase");
        }

        return {
          trip: createdTrip,
          itinerary: json.itinerary as TripItinerary,
          saveStatus: json.saveStatus as SaveStatus,
        };
      } catch {
        return { error: "Network error while creating your trip itinerary." };
      }
    },
    [applyTrips, visitorId]
  );

  const deleteTrip = useCallback(
    async (tripId: string): Promise<{ deleted: boolean; error?: string }> => {
      const vid = visitorId || getOrCreateVisitorId();
      const previous = tripsRef.current;
      applyTrips(
        previous.filter((t) => t.id !== tripId),
        true
      );

      try {
        const res = await fetch(
          `/api/trips/${encodeURIComponent(tripId)}?visitorId=${encodeURIComponent(vid)}`,
          { method: "DELETE" }
        );
        if (!res.ok && res.status !== 404) {
          applyTrips(previous, true);
          return { deleted: false, error: "Could not delete trip from server." };
        }
        return { deleted: true };
      } catch {
        return { deleted: true, error: "Deleted locally; cloud sync unavailable." };
      }
    },
    [applyTrips, visitorId]
  );

  return {
    visitorId,
    favorites,
    trips,
    loadingFavorites,
    loadingTrips,
    storageMode,
    isFavorite,
    toggleFavorite,
    createTrip,
    deleteTrip,
    refreshData: () => refreshData(visitorId),
  };
}
