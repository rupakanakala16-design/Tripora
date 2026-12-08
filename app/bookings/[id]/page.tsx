"use client";

import React, { Suspense, use, useCallback, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentStatusLabel,
  type BookingRecord,
} from "@/lib/booking-types";
import BookingHeader from "../../components/BookingHeader";
import RazorpayPaymentPanel from "../../components/RazorpayPaymentPanel";

function BookingDetailContent({ bookingId }: { bookingId: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const isConfirmedView = searchParams.get("confirmed") === "1";

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);

  // Guest reference + email recovery state when accessed without matching cookie/token
  const [lookupRef, setLookupRef] = useState("");
  const [lookupEmail, setLookupEmail] = useState("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [verifyingLookup, setVerifyingLookup] = useState(false);

  const resolveToken = useCallback(() => {
    const paramToken = searchParams.get("token");
    if (paramToken) return paramToken;
    try {
      return sessionStorage.getItem(`tripora_booking_token_${bookingId}`) || "";
    } catch {
      return "";
    }
  }, [bookingId, searchParams]);

  const fetchBooking = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken ?? resolveToken();
      const query = token ? `?token=${encodeURIComponent(token)}` : "";

      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}${query}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (res.status === 401 || res.status === 403) {
          setAccessDenied(true);
          setErrorMsg(null);
          return;
        }
        if (!res.ok) {
          setErrorMsg(json.error || "Booking not found.");
          return;
        }
        setAccessDenied(false);
        setErrorMsg(null);
        setBooking(json.booking as BookingRecord);
      } catch {
        setErrorMsg("Unable to fetch booking details right now.");
      } finally {
        setLoading(false);
      }
    },
    [bookingId, resolveToken]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      await Promise.resolve();
      if (!active) return;
      await fetchBooking();
    };
    void init();
    return () => {
      active = false;
    };
  }, [fetchBooking]);

  const handleLookupUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingLookup(true);
    setLookupError(null);

    try {
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingReference: lookupRef,
          email: lookupEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLookupError(json.error || "Reference and email did not match.");
        return;
      }

      const targetId = json.bookingId as string;
      const newToken = json.accessToken as string;
      try {
        sessionStorage.setItem(`tripora_booking_token_${targetId}`, newToken);
      } catch {
        // Ignore storage error
      }
      if (targetId === bookingId) {
        await fetchBooking(newToken);
      } else {
        router.push(`/bookings/${encodeURIComponent(targetId)}?token=${encodeURIComponent(newToken)}`);
      }
    } catch {
      setLookupError("Network error verifying booking.");
    } finally {
      setVerifyingLookup(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!booking) return;
    setCancelling(true);
    try {
      const token = resolveToken();
      const res = await fetch(
        `/api/bookings/${encodeURIComponent(booking.id)}${token ? `?token=${encodeURIComponent(token)}` : ""}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "cancel", accessToken: token || undefined }),
        }
      );
      const json = await res.json();
      if (res.ok && json.booking) {
        setBooking(json.booking as BookingRecord);
      } else {
        setErrorMsg(json.error || "Unable to cancel booking.");
      }
    } catch {
      setErrorMsg("Network error cancelling booking.");
    } finally {
      setCancelling(false);
    }
  };

  return (
    <div className="relative z-10 max-w-5xl mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/bookings"
          className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-[#FF9FC7]"
        >
          ← Back to My Bookings
        </Link>
        <Link
          href="/packages"
          className="text-xs font-mono uppercase tracking-wider text-[#FFD1E3] hover:text-white"
        >
          Explore More Packages →
        </Link>
      </div>

      {loading && (
        <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
          Retrieving protected reservation record...
        </div>
      )}

      {!loading && accessDenied && (
        <section className="bento-card-glass p-7 sm:p-9 max-w-xl mx-auto space-y-5">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
              PRIVATE BOOKING PROTECTION
            </span>
            <h1 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
              Verify Booking Reference &amp; Email
            </h1>
            <p className="text-xs text-[#E8CBD8]/80 mt-2 leading-relaxed">
              For your privacy, bookings cannot be opened solely by ID. Enter your Tripora Booking Reference (e.g. TRP-2026-XXXXXX) and primary traveller email address to access this record.
            </p>
          </div>

          <form onSubmit={handleLookupUnlock} className="space-y-4">
            <div>
              <label className="block text-[11px] font-mono uppercase text-[#E8CBD8] mb-1">
                Booking Reference
              </label>
              <input
                type="text"
                value={lookupRef}
                onChange={(e) => setLookupRef(e.target.value)}
                placeholder="TRP-2026-XXXXXX"
                className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-mono uppercase text-[#E8CBD8] mb-1">
                Primary Traveller Email
              </label>
              <input
                type="email"
                value={lookupEmail}
                onChange={(e) => setLookupEmail(e.target.value)}
                placeholder="aarav@example.com"
                className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
              />
            </div>
            {lookupError && (
              <p className="text-xs font-mono text-[#FF9FC7]">{lookupError}</p>
            )}
            <button
              type="submit"
              disabled={verifyingLookup}
              className="btn-tripora-cta w-full justify-center !py-3 !text-xs"
            >
              {verifyingLookup ? "Verifying..." : "Unlock Booking Details →"}
            </button>
          </form>
        </section>
      )}

      {!loading && errorMsg && !accessDenied && (
        <div className="bento-card-glass p-8 text-center space-y-3">
          <p className="text-base text-[#FFD1E3]">{errorMsg}</p>
          <Link href="/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
            Go to My Bookings
          </Link>
        </div>
      )}

      {!loading && booking && (
        <div className="space-y-7">
          {/* Confirmation Header Card */}
          <section className="bento-card-glass p-6 sm:p-8 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="editorial-badge mb-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
                  <span>
                    {isConfirmedView
                      ? "TRIPORA RESERVATION RECORDED"
                      : "TRIPORA BOOKING DOSSIER"}
                  </span>
                </div>
                <h1 className="font-display font-extrabold text-2xl sm:text-4xl text-[#FFFDFE] tracking-tight">
                  {booking.trip_title}
                </h1>
                <p className="text-xs font-mono text-[#FF9FC7] mt-1">
                  Booking Reference:{" "}
                  <span className="text-[#FFFDFE] font-bold" data-testid="booking-reference">
                    {booking.booking_reference}
                  </span>{" "}
                  • {booking.booking_type === "fixed_package" ? "Fixed Package" : "Accepted Custom Quote"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="px-3 py-1 rounded-full bg-[#FF9FC7]/20 border border-[#FF9FC7]/50 text-xs font-mono text-[#FFD1E3]"
                  data-testid="booking-status-pill"
                >
                  {formatBookingStatusLabel(booking.booking_status)}
                </span>
                <span
                  className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/15 text-xs font-mono text-[#E8CBD8]"
                  data-testid="payment-status-pill"
                >
                  {formatPaymentStatusLabel(booking.payment_status)}
                </span>
              </div>
            </div>
          </section>

          {/* Unified Razorpay Test Mode Payment Section */}
          <RazorpayPaymentPanel
            booking={booking}
            accessToken={resolveToken()}
            onBookingUpdated={setBooking}
          />

          {/* Details + Price Snapshot Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              {/* Destination & Dates */}
              <div className="bento-card-glass p-6 space-y-4">
                <div className="flex items-center gap-4">
                  <div className="relative w-20 h-20 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0">
                    <Image
                      src={booking.destination_image}
                      alt={booking.destination_name}
                      fill
                      sizes="88px"
                      className="object-cover"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                      DESTINATION
                    </span>
                    <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                      {booking.destination_name}
                    </h2>
                    <p className="text-xs font-mono text-[#E8CBD8]/80 mt-1">
                      Travel Dates: {booking.departure_date}
                      {booking.return_date ? ` → ${booking.return_date}` : ""}
                    </p>
                  </div>
                </div>

                {booking.quotation_id && (
                  <div className="p-3 rounded-xl bg-white/[0.04] border border-white/10 text-xs font-mono text-[#FFD1E3]">
                    Accepted Quotation Reference: {booking.quotation_id}
                  </div>
                )}
              </div>

              {/* Contact & Travellers */}
              <div className="bento-card-glass p-6 space-y-4">
                <h3 className="font-display font-bold text-lg text-[#FFFDFE]">
                  Customer Contact &amp; Travellers ({booking.traveller_count})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                    <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                      Primary Traveller
                    </span>
                    <span className="text-[#FFFDFE] font-semibold">
                      {booking.primary_contact.fullName}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                    <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                      Email &amp; Phone
                    </span>
                    <span className="text-[#FFFDFE] block">
                      {booking.primary_contact.email}
                    </span>
                    <span className="text-[#E8CBD8]/80 font-mono">
                      {booking.primary_contact.phone}
                    </span>
                  </div>
                </div>

                {booking.additional_travellers.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/75">
                      Additional Travellers
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {booking.additional_travellers.map((t, i) => (
                        <span
                          key={i}
                          className="px-3 py-1 rounded-full bg-white/[0.05] border border-white/15 text-xs text-[#FFFDFE]"
                        >
                          {t.fullName}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {booking.booking_notes && (
                  <div className="pt-2 border-t border-white/10 text-xs">
                    <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/75 block mb-1">
                      Booking Notes
                    </span>
                    <p className="text-[#E8CBD8] italic">{booking.booking_notes}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Price Snapshot & Actions */}
            <div className="lg:col-span-5 space-y-6">
              <div className="bento-card-glass p-6 space-y-4">
                <h3 className="font-display font-bold text-lg text-[#FFFDFE]">
                  Booking Summary (INR ₹)
                </h3>

                <div className="space-y-2 text-xs">
                  {booking.price_snapshot.perPersonPrice !== null ? (
                    <div className="flex justify-between">
                      <span className="text-[#E8CBD8]">
                        {formatINR(booking.price_snapshot.perPersonPrice)} ×{" "}
                        {booking.traveller_count} guests
                      </span>
                      <span className="font-mono text-[#FFFDFE]">
                        {formatINR(booking.price_snapshot.baseSubtotal)}
                      </span>
                    </div>
                  ) : (
                    booking.price_snapshot.costBreakdown?.map((item, idx) => (
                      <div key={idx} className="flex justify-between text-[11px]">
                        <span className="text-[#E8CBD8]/90">{item.label}</span>
                        <span className="font-mono text-[#FFFDFE]">
                          {formatINR(item.amount)}
                        </span>
                      </div>
                    ))
                  )}

                  {booking.selected_addons.map((addon) => (
                    <div key={addon.id} className="flex justify-between text-[#FFD1E3]">
                      <span>+ {addon.name}</span>
                      <span className="font-mono">{formatINR(addon.totalPrice)}</span>
                    </div>
                  ))}

                  {booking.price_snapshot.discountAmount > 0 && (
                    <div className="flex justify-between text-[#FF9FC7]">
                      <span>{booking.price_snapshot.discountReason || "Discount"}</span>
                      <span className="font-mono">
                        −{formatINR(booking.price_snapshot.discountAmount)}
                      </span>
                    </div>
                  )}

                  <div className="flex justify-between">
                    <span className="text-[#E8CBD8]/80">
                      Taxes &amp; Fees ({booking.price_snapshot.taxRatePercent}% GST)
                    </span>
                    <span className="font-mono text-[#FFFDFE]">
                      {formatINR(booking.price_snapshot.taxAmount)}
                    </span>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/15 flex items-baseline justify-between">
                  <span className="text-xs font-mono uppercase text-[#E8CBD8]">
                    Total Amount
                  </span>
                  <span className="font-display font-extrabold text-2xl text-[#FFD1E3]">
                    {formatINR(booking.total_amount)}
                  </span>
                </div>

                <div className="pt-3 border-t border-white/10 text-[11px] font-mono text-[#E8CBD8]/70 space-y-1">
                  <div>
                    Created: {new Date(booking.created_at).toLocaleString()}
                  </div>
                </div>

                <div className="pt-2 flex flex-col gap-2.5">
                  <Link
                    href="/bookings"
                    className="btn-tripora-cta w-full justify-center !py-3 !text-xs whitespace-nowrap"
                  >
                    View My Bookings →
                  </Link>

                  {booking.booking_status !== "cancelled" && (
                    <button
                      type="button"
                      disabled={cancelling}
                      onClick={() => void handleCancelBooking()}
                      className="w-full py-2.5 rounded-full bg-[#FF6FAE]/15 hover:bg-[#FF6FAE]/25 border border-[#FF6FAE]/40 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
                    >
                      {cancelling ? "Cancelling..." : "Cancel Reservation"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function BookingConfirmationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <BookingHeader subtitle="BOOKING CONFIRMATION & DETAILS" activeNav="bookings" />
      <Suspense
        fallback={
          <div className="max-w-5xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading booking details...
          </div>
        }
      >
        <BookingDetailContent bookingId={id} />
      </Suspense>
    </main>
  );
}
