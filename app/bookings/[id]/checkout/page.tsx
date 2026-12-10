"use client";

import React, { Suspense, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { fetchAuthorizedBookingClient } from "@/lib/booking-checkout-client";
import type { BookingRecord, PaymentPlan } from "@/lib/booking-types";
import BookingHeader from "../../../components/BookingHeader";
import DemoCheckoutWidget from "../../../components/DemoCheckoutWidget";

function CheckoutContent({ bookingId }: { bookingId: string }) {
  const searchParams = useSearchParams();

  const [booking, setBooking] = useState<BookingRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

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

  const token = resolveToken();
  const tokenQuery = token ? `?token=${encodeURIComponent(token)}` : "";
  const pendingTxnParam = searchParams.get("pendingTxnid") || "";
  const queryPlan = searchParams.get("plan");
  const initialPlan: PaymentPlan | undefined =
    queryPlan === "advance" || queryPlan === "full" ? queryPlan : undefined;

  const loadBooking = useCallback(
    async (explicitToken?: string) => {
      const tk = explicitToken ?? resolveToken();
      try {
        const result = await fetchAuthorizedBookingClient(bookingId, tk);
        if (result.status === 401 || result.status === 403) {
          setAccessDenied(true);
          setErrorMsg(null);
          return;
        }
        if (!result.ok || !result.booking) {
          setErrorMsg(result.error || "Booking not found.");
          return;
        }
        setBooking(result.booking);
        setAccessDenied(false);
        setErrorMsg(null);
      } catch {
        setErrorMsg("Network error loading booking checkout details.");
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
      await loadBooking();
    };
    void init();
    return () => {
      active = false;
    };
  }, [loadBooking]);

  const handleLookupUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyingLookup(true);
    setLookupError(null);
    try {
      const res = await fetch("/api/bookings/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingReference: lookupRef, email: lookupEmail }),
      });
      const json = await res.json();
      if (!res.ok) {
        setLookupError(json.error || "Verification failed.");
        return;
      }
      const nextToken = json.accessToken as string;
      try {
        sessionStorage.setItem(`tripora_booking_token_${bookingId}`, nextToken);
      } catch {
        // Ignore storage error
      }
      setLoading(true);
      await loadBooking(nextToken);
    } catch {
      setLookupError("Network error verifying booking reference.");
    } finally {
      setVerifyingLookup(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
        Loading Tripora checkout &amp; server-verified pricing...
      </div>
    );
  }

  if (accessDenied) {
    return (
      <div className="max-w-xl mx-auto px-6 py-14">
        <section className="bento-card-glass p-8 space-y-5">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
              PROTECTED CHECKOUT
            </span>
            <h1 className="font-display font-bold text-2xl text-[#FFFDFE] mt-1">
              Verify Booking Reference &amp; Email
            </h1>
            <p className="text-xs text-[#E8CBD8]/80 mt-2">
              Enter your Tripora Booking Reference and primary traveller email to proceed to checkout.
            </p>
          </div>
          <form onSubmit={handleLookupUnlock} className="space-y-4">
            <input
              type="text"
              required
              value={lookupRef}
              onChange={(e) => setLookupRef(e.target.value)}
              placeholder="TRP-2026-XXXXXX"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] font-mono"
            />
            <input
              type="email"
              required
              value={lookupEmail}
              onChange={(e) => setLookupEmail(e.target.value)}
              placeholder="Primary traveller email"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE]"
            />
            {lookupError && <p className="text-xs font-mono text-[#FF9FC7]">{lookupError}</p>}
            <button
              type="submit"
              disabled={verifyingLookup}
              className="btn-tripora-cta w-full justify-center !py-3 !text-xs"
            >
              {verifyingLookup ? "Verifying..." : "Unlock Checkout →"}
            </button>
          </form>
        </section>
      </div>
    );
  }

  if (errorMsg || !booking) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-14">
        <div className="bento-card-glass p-10 text-center space-y-4">
          <p className="text-base text-[#FFD1E3]">{errorMsg || "Booking not found."}</p>
          <Link href="/bookings" className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
            Return to My Bookings
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-10 space-y-7">
      {/* Top Action Breadcrumb & Demo Warning Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href={`/bookings/${encodeURIComponent(booking.id)}${tokenQuery}`}
          data-testid="back-to-booking-link"
          className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-[#FFFDFE] transition-colors"
        >
          ← Back to Booking ({booking.booking_reference})
        </Link>

        <div
          data-testid="demo-mode-banner"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] font-mono bg-[#16B8B0]/15 border-[#16B8B0]/50 text-[#7EEAE4]"
        >
          <span className="w-2 h-2 rounded-full animate-pulse bg-[#16B8B0]" />
          <span>
            TRIPORA DEMO GATEWAY • STUDENT PROJECT SIMULATION (NO REAL MONEY TRANSFERRED)
          </span>
        </div>
      </div>

      <DemoCheckoutWidget
        booking={booking}
        accessToken={token}
        initialPlan={initialPlan}
        pendingTxnParam={pendingTxnParam}
        onBookingUpdated={setBooking}
      />
    </div>
  );
}

export default function BookingCheckoutPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      <div className="fixed top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(22,184,176,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <BookingHeader subtitle="SECURE TRIP PAYMENT CHECKOUT" activeNav="bookings" />

      <Suspense
        fallback={
          <div className="max-w-6xl mx-auto px-6 py-16 text-center text-xs font-mono text-[#E8CBD8]">
            Loading payment selection...
          </div>
        }
      >
        <CheckoutContent bookingId={id} />
      </Suspense>
    </main>
  );
}
