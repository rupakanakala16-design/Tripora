"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  isBookingPartiallyPaid,
  type BookingRecord,
} from "@/lib/booking-types";
import BookingHeader from "../components/BookingHeader";

export default function MyBookingsPage() {
  const router = useRouter();
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [lookupRef, setLookupRef] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [lookingUp, setLookingUp] = useState(false);

  useEffect(() => {
    let active = true;
    const loadBookings = async () => {
      try {
        const res = await fetch("/api/bookings", { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load bookings.");
        if (active) {
          setBookings(Array.isArray(json.bookings) ? json.bookings : []);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to fetch bookings.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadBookings();
    return () => {
      active = false;
    };
  }, []);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookingUp(true);
    setLookupError(null);
    try {
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingReference: lookupRef, email: lookupEmail }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLookupError(json.error || "Booking reference and email do not match.");
        return;
      }

      const id = json.bookingId as string;
      const token = json.accessToken as string;
      try {
        sessionStorage.setItem(`tripora_booking_token_${id}`, token);
      } catch {
        // Ignore storage error
      }
      router.push(`/bookings/${encodeURIComponent(id)}?token=${encodeURIComponent(token)}`);
    } catch {
      setLookupError("Network error looking up booking.");
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <BookingHeader subtitle="MY BOOKINGS" activeNav="bookings" />

      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-12">
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div>
            <div className="editorial-badge mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
              <span>PROTECTED GUEST RESERVATIONS</span>
            </div>
            <h1 className="font-display font-extrabold text-3xl sm:text-5xl text-[#FFFDFE] tracking-tight">
              My Bookings ({bookings.length})
            </h1>
            <p className="text-sm text-[#E8CBD8]/80 max-w-2xl mt-2 font-light">
              View reservations made in your current encrypted guest session. Bookings from other customers are strictly isolated.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/custom-trips"
              className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
            >
              Custom Quotations
            </Link>
            <Link href="/packages" className="btn-tripora-cta !py-2.5 !px-5 !text-xs">
              + Book a Package
            </Link>
          </div>
        </section>

        {loading && (
          <div className="bento-card-glass p-10 text-center text-xs font-mono text-[#E8CBD8]">
            Loading your reservations...
          </div>
        )}

        {error && (
          <div className="bento-card-glass p-6 text-xs font-mono text-[#FFD1E3]">{error}</div>
        )}

        {!loading && !error && bookings.length === 0 && (
          <div className="bento-card-glass p-10 text-center space-y-4">
            <p className="text-lg font-medium text-[#FFFDFE]">
              No bookings recorded in this browser session yet.
            </p>
            <p className="text-xs text-[#E8CBD8]/80 max-w-md mx-auto">
              Book a curated travel package or accept an owner custom trip quotation to see your reservation cards here.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link href="/packages" className="btn-tripora-cta !py-2.5 !px-6 !text-xs">
                Explore Packages →
              </Link>
              <Link
                href="/custom-trips"
                className="px-5 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#FFD1E3]"
              >
                Custom Trip Quotes
              </Link>
            </div>
          </div>
        )}

        {!loading && bookings.length > 0 && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {bookings.map((b) => (
              <article
                key={b.id}
                className="bento-card-glass p-6 flex flex-col justify-between gap-5"
              >
                <div className="flex items-start gap-4">
                  <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0">
                    <Image
                      src={b.destination_image}
                      alt={b.destination_name}
                      fill
                      sizes="88px"
                      className="object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-[#FF9FC7] font-semibold">
                        {b.booking_reference}
                      </span>
                      <span className="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-[#FF9FC7]/20 border border-[#FF9FC7]/40 text-[#FFD1E3]">
                        {formatBookingStatusLabel(b.booking_status)}
                      </span>
                    </div>
                    <h2 className="font-display font-bold text-xl text-[#FFFDFE] mt-1 truncate">
                      {b.trip_title}
                    </h2>
                    <p className="text-xs font-mono text-[#E8CBD8]/80 mt-1">
                      {b.destination_name} • {b.departure_date}
                      {b.return_date ? ` → ${b.return_date}` : ""}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-4 border-t border-white/10 text-xs">
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                      Travellers
                    </span>
                    <span className="font-semibold text-[#FFFDFE]">
                      {b.traveller_count} {b.traveller_count === 1 ? "Guest" : "Guests"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                      Total / Paid
                    </span>
                    <span className="font-display font-bold text-base text-[#FFD1E3] block">
                      {formatINR(b.total_amount)}
                    </span>
                    {(b.amount_paid || 0) > 0 && (
                      <span className="text-[10px] font-mono text-emerald-200 block">
                        Paid {formatINR(b.amount_paid || 0)}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                      Payment
                    </span>
                    <span className="font-mono text-[#E8CBD8] block">
                      {formatPaymentStatusLabel(b.payment_status)}
                    </span>
                    {isBookingPartiallyPaid(b.payment_status) && (b.remaining_balance || 0) > 0 && (
                      <span className="text-[10px] font-mono text-amber-200 block">
                        Bal {formatINR(b.remaining_balance || 0)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/65">
                    {b.booking_type === "fixed_package" ? "Fixed Package" : "Custom Quotation"}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {b.booking_status !== "cancelled" &&
                      b.booking_status !== "rejected" &&
                      !isBookingFullyPaid(b.payment_status) &&
                      b.payment_status !== "refunded" && (
                        <Link
                          href={`/bookings/${encodeURIComponent(b.id)}/checkout`}
                          className="btn-tripora-cta !py-2 !px-4 !text-xs"
                        >
                          {isBookingPartiallyPaid(b.payment_status)
                            ? `Pay Balance ${formatINR(b.remaining_balance ?? b.total_amount)} →`
                            : `Proceed to Payment ${formatINR(b.total_amount)} →`}
                        </Link>
                      )}
                    <Link
                      href={`/bookings/${encodeURIComponent(b.id)}`}
                      className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-[#FFD1E3]"
                    >
                      Open Details →
                    </Link>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Secure Guest Recovery Card */}
        <section className="bento-card-glass p-6 sm:p-8">
          <div className="max-w-3xl space-y-4">
            <div>
              <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                RETURNING GUEST ACCESS
              </span>
              <h2 className="font-display font-bold text-xl text-[#FFFDFE] mt-1">
                Locate a Booking by Reference &amp; Email
              </h2>
              <p className="text-xs text-[#E8CBD8]/75 mt-1">
                Using a different browser or cleared session? Enter both your booking reference number and primary traveller email to unlock your reservation securely.
              </p>
            </div>

            <form onSubmit={handleLookup} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-4">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Booking Reference
                </label>
                <input
                  type="text"
                  value={lookupRef}
                  onChange={(e) => setLookupRef(e.target.value)}
                  placeholder="TRP-2026-XXXXXX"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE] font-mono"
                />
              </div>
              <div className="md:col-span-5">
                <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
                  Primary Email Address
                </label>
                <input
                  type="email"
                  value={lookupEmail}
                  onChange={(e) => setLookupEmail(e.target.value)}
                  placeholder="aarav@example.com"
                  className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE]"
                />
              </div>
              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={lookingUp}
                  className="btn-tripora-cta w-full justify-center !py-2.5 !text-xs whitespace-nowrap"
                >
                  {lookingUp ? "Searching..." : "Access Booking →"}
                </button>
              </div>
            </form>
            {lookupError && (
              <p className="text-xs font-mono text-[#FF9FC7]">{lookupError}</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
