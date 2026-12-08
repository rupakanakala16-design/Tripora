import React from "react";
import Link from "next/link";

export default function TriporaNotFoundPage() {
  return (
    <main className="min-h-screen w-full bg-[#09080B] text-[#FFFDFE] flex items-center justify-center px-6 py-16">
      <section className="bento-card-glass max-w-lg w-full p-8 text-center space-y-5">
        <span className="inline-flex px-3 py-1 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-[10px] font-mono uppercase tracking-widest text-[#FFD1E3]">
          404 • DESTINATION NOT FOUND
        </span>
        <h1 className="font-display font-bold text-3xl text-[#FFFDFE]">
          This Route Hasn&apos;t Been Mapped
        </h1>
        <p className="text-xs sm:text-sm text-[#E8CBD8]/80 leading-relaxed">
          The page or itinerary you requested may have moved. Explore curated travel packages or inspect your existing bookings below.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link href="/" className="btn-tripora-cta !py-3 !px-6 !text-xs">
            Explore Tripora →
          </Link>
          <Link
            href="/packages"
            className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#E8CBD8]"
          >
            Packages
          </Link>
          <Link
            href="/bookings"
            className="px-5 py-3 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#FFD1E3]"
          >
            My Bookings
          </Link>
        </div>
      </section>
    </main>
  );
}
