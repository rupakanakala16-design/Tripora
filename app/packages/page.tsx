"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { formatINR, type TravelPackage } from "@/lib/booking-types";
import BookingHeader from "../components/BookingHeader";

export default function PackagesCatalogPage() {
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedDest, setSelectedDest] = useState<string>("all");

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch("/api/packages", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load packages");
        if (active) {
          setPackages(Array.isArray(json.packages) ? json.packages : []);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load packages.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const destinationFilters = useMemo(() => {
    const map = new Map<string, string>();
    for (const pkg of packages) {
      map.set(pkg.destination_id, pkg.destination_name);
    }
    return Array.from(map.entries());
  }, [packages]);

  const filteredPackages = useMemo(() => {
    if (selectedDest === "all") return packages;
    return packages.filter((p) => p.destination_id === selectedDest);
  }, [packages, selectedDest]);

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <BookingHeader subtitle="CURATED TRAVEL PACKAGES" activeNav="packages" />

      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-10">
        {/* Editorial Intro */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <div className="editorial-badge mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
              <span>TRAVEL PACKAGES</span>
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl text-[#FFFDFE] tracking-tight">
              Choose Your Trip Package
            </h1>
            <p className="text-sm sm:text-base text-[#E8CBD8]/80 max-w-2xl mt-3 font-light leading-relaxed">
              Multi-day trips with open travel dates, comfortable hotel stays, and clear pricing. Want a custom trip?{" "}
              <Link href="/custom-trips" className="text-[#FF9FC7] hover:text-[#FFD1E3] underline">
                See Custom Trip Quotes →
              </Link>
            </p>
          </div>

          <Link
            href="/custom-trips"
            className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-[#FFD1E3]/25 text-xs font-mono uppercase tracking-wider text-[#FFD1E3] transition-colors self-start lg:self-auto"
          >
            Custom Trip Quotes →
          </Link>
        </section>

        {/* Destination Filter Pills */}
        {destinationFilters.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedDest("all")}
              className={`px-3.5 py-1.5 rounded-full text-xs font-mono uppercase tracking-wider border transition-all ${
                selectedDest === "all"
                  ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE] font-semibold"
                  : "bg-white/[0.04] border-white/10 text-[#E8CBD8] hover:text-white"
              }`}
            >
              All Destinations ({packages.length})
            </button>
            {destinationFilters.map(([id, name]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSelectedDest(id)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-mono uppercase tracking-wider border transition-all ${
                  selectedDest === id
                    ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE] font-semibold"
                    : "bg-white/[0.04] border-white/10 text-[#E8CBD8] hover:text-white"
                }`}
              >
                {name}
              </button>
            ))}
          </div>
        )}

        {loading && (
          <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
            Loading curated travel packages...
          </div>
        )}

        {error && (
          <div className="bento-card-glass p-6 border-[#FF6FAE]/40 text-xs font-mono text-[#FFD1E3]">
            {error}
          </div>
        )}

        {!loading && !error && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredPackages.map((pkg) => {
              const availableDepartures = pkg.departures.filter((d) => d.is_available);
              const nextDate = availableDepartures[0];
              return (
                <article
                  key={pkg.id}
                  className="bento-card-glass overflow-hidden flex flex-col justify-between group"
                >
                  <div>
                    <div className="relative h-56 w-full overflow-hidden border-b border-white/10">
                      <Image
                        src={pkg.image_url}
                        alt={pkg.title}
                        fill
                        unoptimized={
                          pkg.image_url.startsWith("/api/media/") ||
                          pkg.image_url.startsWith("http")
                        }
                        sizes="(max-width: 768px) 100vw, 33vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/85 via-transparent to-transparent" />
                      <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-white/15 text-[10px] font-mono uppercase tracking-wider text-[#FFD1E3]">
                        {pkg.duration_days}D / {pkg.duration_nights}N
                      </div>
                      {pkg.group_discount_percent > 0 && pkg.group_discount_threshold > 0 && (
                        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-emerald-500/80 backdrop-blur-md text-[10px] font-mono uppercase tracking-wider text-white">
                          {pkg.group_discount_percent}% off ({pkg.group_discount_threshold}+ guests)
                        </div>
                      )}
                      <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between">
                        <span className="text-[11px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                          {pkg.destination_name}
                        </span>
                      </div>
                    </div>

                    <div className="p-6 space-y-3">
                      <h2 className="font-display font-bold text-xl text-[#FFFDFE] leading-snug">
                        {pkg.title}
                      </h2>
                      <p className="text-xs text-[#E8CBD8]/80 leading-relaxed line-clamp-3">
                        {pkg.summary}
                      </p>

                      {Array.isArray(pkg.itinerary) && pkg.itinerary.length > 0 && (
                        <p className="text-[11px] font-mono text-[#7EEAE4]/90 line-clamp-1">
                          Trip Plan ({pkg.itinerary.length} days):{" "}
                          {pkg.itinerary.map((d) => `Day ${d.day}: ${d.title}`).join(" • ")}
                        </p>
                      )}

                      <div className="pt-2 space-y-1.5 text-[11px] text-[#E8CBD8]/90">
                        {pkg.inclusions.slice(0, 2).map((inc, i) => (
                          <div key={i} className="flex items-start gap-2">
                            <span className="text-emerald-300 mt-0.5">✓</span>
                            <span className="line-clamp-1">{inc}</span>
                          </div>
                        ))}
                        {pkg.exclusions.length > 0 && (
                          <div className="flex items-start gap-2 text-[#E8CBD8]/65">
                            <span className="text-rose-300 mt-0.5">✕</span>
                            <span className="line-clamp-1">Not included: {pkg.exclusions[0]}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                        From / Per Person
                      </span>
                      <span className="font-display font-extrabold text-xl text-[#FFFDFE]">
                        {formatINR(pkg.price_per_person)}
                      </span>
                      {nextDate && (
                        <span className="block text-[10px] font-mono text-[#FF9FC7] mt-0.5">
                          Next: {nextDate.departure_date}
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/packages/${pkg.slug}`}
                      className="btn-tripora-cta !py-2.5 !px-5 !text-xs whitespace-nowrap"
                    >
                      Book Now →
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
