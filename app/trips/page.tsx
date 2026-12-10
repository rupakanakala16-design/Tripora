"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { INITIAL_DESTINATIONS, resolveDestinationImage } from "@/lib/destinations";
import { useVisitorData } from "@/lib/useVisitorData";
import BookingHeader from "../components/BookingHeader";
import ItineraryDayCard from "../components/ItineraryDayCard";

export default function MyTripsPage() {
  const {
    favorites,
    trips,
    loadingFavorites,
    loadingTrips,
    toggleFavorite,
    createTrip,
    deleteTrip,
  } = useVisitorData();

  const [selectedDestId, setSelectedDestId] = useState<string>(INITIAL_DESTINATIONS[0].id);
  const [travelMood, setTravelMood] = useState<string>("");
  const [creating, setCreating] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCreateTrip = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const res = await createTrip(selectedDestId, travelMood);
    setCreating(false);

    if (res.error) {
      setErrorMsg(res.error);
      return;
    }

    setTravelMood("");
    setStatusMsg(res.saveStatus?.message || "Trip plan added to your Cart.");
  };

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      {/* Subtle Atmospheric Glows matching Tripora (zero expensive CSS blur passes) */}
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <BookingHeader subtitle="CART & SAVED PLACES" activeNav="trips" />

      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-14">
        {/* Quick Trip Builder */}
        <section className="bento-card-glass p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
            <div>
              <div className="editorial-badge mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
                <span>CART &amp; TRIP PLANNER</span>
              </div>
              <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight flex items-center gap-3">
                <svg className="w-8 h-8 text-[#FF9FC7] flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.5 6h13M9 21a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z" />
                </svg>
                <span>Your Cart</span>
              </h1>
            </div>
            <p className="text-xs sm:text-sm text-[#E8CBD8]/80 max-w-md font-light">
              Create simple 3-day trip plans and keep all your favorite places and saved trips ready in one Cart.
            </p>
          </div>

          <form onSubmit={handleCreateTrip} className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-4">
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-2">
                Destination
              </label>
              <select
                value={selectedDestId}
                onChange={(e) => setSelectedDestId(e.target.value)}
                className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] focus:outline-none focus:border-[#FF9FC7]"
              >
                {INITIAL_DESTINATIONS.map((dest) => (
                  <option key={dest.id} value={dest.id} className="bg-[#1c0f1e] text-[#FFFDFE]">
                    {dest.name} — {dest.region}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-5">
              <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-2">
                Travel Mood or Preference
              </label>
              <input
                type="text"
                value={travelMood}
                onChange={(e) => setTravelMood(e.target.value)}
                placeholder="e.g. Quiet twilight photography and artisan tea villas"
                className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-400 focus:outline-none focus:border-[#FF9FC7]"
              />
            </div>

            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={creating}
                className="btn-tripora-cta w-full !py-3 !text-xs disabled:opacity-60"
              >
                {creating ? "Adding..." : "Add Trip Plan to Cart →"}
              </button>
            </div>
          </form>

          {statusMsg && (
            <div className="mt-4 p-3 rounded-xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]">
              {statusMsg}
            </div>
          )}
          {errorMsg && (
            <div className="mt-4 p-3 rounded-xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]">
              {errorMsg}
            </div>
          )}
        </section>

        {/* Saved Trips List */}
        <section className="space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-2xl text-[#FFFDFE]">
              Saved in Cart ({trips.length})
            </h2>
          </div>

          {loadingTrips && trips.length === 0 ? (
            <div className="bento-card-glass p-8 text-center text-xs font-mono text-[#E8CBD8]">
              Loading your Cart...
            </div>
          ) : trips.length === 0 ? (
            <div className="bento-card-glass p-10 text-center space-y-3">
              <p className="text-base font-medium text-[#FFFDFE]">
                Your Cart is empty right now.
              </p>
              <p className="text-xs text-[#E8CBD8]/75 max-w-md mx-auto">
                Pick a place above or open Start Exploring on the homepage to create and add your first trip plan.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {trips.map((trip) => (
                <article
                  key={trip.id}
                  className="bento-card-glass p-6 flex flex-col justify-between gap-5"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0 bg-black/30">
                          <Image
                            src={resolveDestinationImage(
                              trip.destination_id,
                              trip.destination?.image || trip.destination?.image_url
                            )}
                            alt={trip.destination?.name || trip.destination_id}
                            fill
                            sizes="64px"
                            loading="lazy"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                            {trip.destination?.region || trip.destination_id}
                          </span>
                          <h3 className="font-display font-bold text-xl text-[#FFFDFE] truncate">
                            {trip.itinerary?.title || trip.destination?.name || trip.destination_id}
                          </h3>
                          <p className="text-xs text-[#FFD1E3]/80 mt-0.5">
                            Mood: {trip.travel_mood}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void deleteTrip(trip.id)}
                        className="px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-[#FF6FAE]/15 hover:bg-[#FF6FAE]/30 border border-[#FF6FAE]/40 text-[#FFD1E3] flex-shrink-0 transition-colors"
                      >
                        Delete
                      </button>
                    </div>

                    {trip.itinerary?.days && (
                      <div className="space-y-2.5 pt-3 border-t border-white/10">
                        {trip.itinerary.days.map((day) => (
                          <ItineraryDayCard
                            key={day.day}
                            destinationId={trip.destination_id}
                            destinationName={trip.destination?.name || trip.destination_id}
                            day={day}
                            compact
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-[11px] font-mono text-[#E8CBD8]/70">
                    <span>{trip.itinerary?.pacing || "Curated Pacing"}</span>
                    <div className="flex items-center gap-3">
                      <Link
                        href={`/custom-trips?destinationId=${encodeURIComponent(trip.destination_id)}&tripId=${encodeURIComponent(trip.id)}&mood=${encodeURIComponent(trip.travel_mood)}`}
                        className="text-[#FF9FC7] hover:text-[#FFD1E3] uppercase tracking-wider"
                      >
                        Request Custom Quote →
                      </Link>
                      <span>
                        {new Date(trip.created_at).toLocaleDateString(undefined, {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Saved Favorites */}
        <section className="space-y-5">
          <h2 className="font-display font-bold text-2xl text-[#FFFDFE]">
            Saved Places ({favorites.length})
          </h2>

          {loadingFavorites && favorites.length === 0 ? (
            <div className="bento-card-glass p-8 text-center text-xs font-mono text-[#E8CBD8]">
              Loading saved places...
            </div>
          ) : favorites.length === 0 ? (
            <div className="bento-card-glass p-8 text-center space-y-2">
              <p className="text-sm text-[#FFFDFE]">No saved places yet.</p>
              <p className="text-xs text-[#E8CBD8]/75">
                Browse places on the homepage and tap Save to keep them here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {favorites.map((fav) => {
                const dest = fav.destination;
                return (
                  <div
                    key={fav.destination_id}
                    className="bento-card-glass p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="flex items-center gap-3.5">
                      <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0 bg-black/30">
                        <Image
                          src={resolveDestinationImage(
                            fav.destination_id,
                            dest?.image || dest?.image_url
                          )}
                          alt={dest?.name || fav.destination_id}
                          fill
                          sizes="64px"
                          loading="lazy"
                          className="object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display font-bold text-lg text-[#FFFDFE] truncate">
                          {dest?.name || fav.destination_id}
                        </h3>
                        <p className="text-xs font-mono text-[#FF9FC7] truncate">
                          {dest?.region || "Saved Destination"}
                        </p>
                        <p className="text-[11px] text-[#E8CBD8]/70 truncate">
                          {dest?.location || dest?.region || "India"} • {dest?.season}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDestId(fav.destination_id);
                          window.scrollTo({ top: 0, behavior: "smooth" });
                        }}
                        className="text-xs font-mono uppercase tracking-wider text-[#FFD1E3] hover:text-white"
                      >
                        Plan Trip ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFavorite(fav.destination_id)}
                        className="text-xs font-mono uppercase tracking-wider text-[#FF6FAE] hover:text-[#FFD1E3]"
                      >
                        Remove ♥
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
