"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentPlanLabel,
  formatPaymentStatusLabel,
  isBookingFullyPaid,
  isBookingPartiallyPaid,
  type OwnerBookingRecord,
} from "@/lib/booking-types";
import { INITIAL_DESTINATIONS } from "@/lib/destinations";
import OwnerPortalShell from "../../components/OwnerPortalShell";

function OwnerBookingsTableContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const searchParams = useSearchParams();

  const [bookings, setBookings] = useState<OwnerBookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [destinationFilter, setDestinationFilter] = useState(
    searchParams.get("destination") || "all"
  );
  const [bookingTypeFilter, setBookingTypeFilter] = useState(
    searchParams.get("bookingType") || "all"
  );
  const [bookingStatusFilter, setBookingStatusFilter] = useState(
    searchParams.get("bookingStatus") || "all"
  );
  const [paymentStatusFilter, setPaymentStatusFilter] = useState(
    searchParams.get("paymentStatus") || "all"
  );
  const [sortOrder, setSortOrder] = useState<
    "newest" | "oldest" | "travel_asc" | "travel_desc"
  >("newest");

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const loadBookings = async () => {
      const qs = new URLSearchParams();
      if (searchQuery.trim()) qs.set("q", searchQuery.trim());
      if (destinationFilter !== "all") qs.set("destination", destinationFilter);
      if (bookingTypeFilter !== "all") qs.set("bookingType", bookingTypeFilter);
      if (bookingStatusFilter !== "all") qs.set("bookingStatus", bookingStatusFilter);
      if (paymentStatusFilter !== "all") qs.set("paymentStatus", paymentStatusFilter);
      qs.set("sort", sortOrder);

      try {
        const res = await fetch(`/api/owner/bookings?${qs.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load bookings.");
        if (active) {
          setBookings(Array.isArray(json.bookings) ? json.bookings : []);
          setError(null);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError" && active) {
          setError(err instanceof Error ? err.message : "Failed to load bookings.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const timer = setTimeout(() => {
      void loadBookings();
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [
    searchQuery,
    destinationFilter,
    bookingTypeFilter,
    bookingStatusFilter,
    paymentStatusFilter,
    sortOrder,
    onUnauthorized,
  ]);

  const resetFilters = () => {
    setSearchQuery("");
    setDestinationFilter("all");
    setBookingTypeFilter("all");
    setBookingStatusFilter("all");
    setPaymentStatusFilter("all");
    setSortOrder("newest");
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
            CENTRAL BOOKINGS LEDGER
          </span>
          <h1 className="font-display font-extrabold text-3xl text-[#FFFDFE] mt-1">
            All Customer Bookings ({bookings.length})
          </h1>
        </div>
        <button
          type="button"
          onClick={resetFilters}
          className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase tracking-wider text-[#FFD1E3] self-start sm:self-auto"
        >
          Reset Filters
        </button>
      </section>

      {/* Search, Filters & Sort Controls */}
      <section className="bento-card-glass p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div className="lg:col-span-2">
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
            Search Reference ID or Customer Name
          </label>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="e.g. TRP-2026-... or Aarav"
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
          />
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
            Destination
          </label>
          <select
            value={destinationFilter}
            onChange={(e) => setDestinationFilter(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-xs text-[#FFFDFE]"
          >
            <option value="all" className="bg-[#1c0f1e]">All Destinations</option>
            {INITIAL_DESTINATIONS.map((d) => (
              <option key={d.id} value={d.id} className="bg-[#1c0f1e]">
                {d.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
            Booking Type
          </label>
          <select
            value={bookingTypeFilter}
            onChange={(e) => setBookingTypeFilter(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-xs text-[#FFFDFE]"
          >
            <option value="all" className="bg-[#1c0f1e]">All Types</option>
            <option value="fixed_package" className="bg-[#1c0f1e]">Fixed Package</option>
            <option value="custom_trip" className="bg-[#1c0f1e]">Custom Trip</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
            Booking Status
          </label>
          <select
            value={bookingStatusFilter}
            onChange={(e) => setBookingStatusFilter(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-xs text-[#FFFDFE]"
          >
            <option value="all" className="bg-[#1c0f1e]">All Statuses</option>
            <option value="awaiting_confirmation" className="bg-[#1c0f1e]">Awaiting Confirmation</option>
            <option value="pending" className="bg-[#1c0f1e]">Pending</option>
            <option value="confirmed" className="bg-[#1c0f1e]">Confirmed</option>
            <option value="rejected" className="bg-[#1c0f1e]">Rejected</option>
            <option value="cancelled" className="bg-[#1c0f1e]">Cancelled</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8] mb-1">
            Payment Status / Sort
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={paymentStatusFilter}
              onChange={(e) => setPaymentStatusFilter(e.target.value)}
              aria-label="Filter by payment status"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-2 py-2.5 text-[11px] text-[#FFFDFE]"
            >
              <option value="all" className="bg-[#1c0f1e]">All Pay</option>
              <option value="not_started" className="bg-[#1c0f1e]">Not Started</option>
              <option value="pending" className="bg-[#1c0f1e]">Pending</option>
              <option value="partially_paid" className="bg-[#1c0f1e]">Partially Paid</option>
              <option value="paid" className="bg-[#1c0f1e]">Paid</option>
              <option value="verified" className="bg-[#1c0f1e]">Verified</option>
              <option value="failed" className="bg-[#1c0f1e]">Failed</option>
              <option value="refunded" className="bg-[#1c0f1e]">Refunded</option>
            </select>
            <select
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(
                  e.target.value as "newest" | "oldest" | "travel_asc" | "travel_desc"
                )
              }
              aria-label="Sort bookings"
              className="w-full rounded-xl bg-black/50 border border-white/20 px-2 py-2.5 text-[11px] text-[#FFFDFE]"
            >
              <option value="newest" className="bg-[#1c0f1e]">Newest</option>
              <option value="oldest" className="bg-[#1c0f1e]">Oldest</option>
              <option value="travel_asc" className="bg-[#1c0f1e]">Travel ↑</option>
              <option value="travel_desc" className="bg-[#1c0f1e]">Travel ↓</option>
            </select>
          </div>
        </div>
      </section>

      {loading && (
        <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
          Loading reservations...
        </div>
      )}

      {error && (
        <div className="bento-card-glass p-6 text-xs font-mono text-[#FFD1E3]">{error}</div>
      )}

      {!loading && !error && bookings.length === 0 && (
        <div className="bento-card-glass p-10 text-center space-y-2">
          <p className="text-base text-[#FFFDFE]">No bookings match your current filters.</p>
          <p className="text-xs text-[#E8CBD8]/75">
            Try clearing search terms or switching status filters back to All.
          </p>
        </div>
      )}

      {/* Desktop Table */}
      {!loading && !error && bookings.length > 0 && (
        <>
          <div className="hidden lg:block bento-card-glass overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7]">
                  <th className="py-4 px-4">Reference ID</th>
                  <th className="py-4 px-4">Customer</th>
                  <th className="py-4 px-4">Destination</th>
                  <th className="py-4 px-4">Package / Custom Trip</th>
                  <th className="py-4 px-4">Type</th>
                  <th className="py-4 px-4">Travel Date</th>
                  <th className="py-4 px-4">Guests</th>
                  <th className="py-4 px-4">Amount</th>
                  <th className="py-4 px-4">Booking Status</th>
                  <th className="py-4 px-4">Payment &amp; Gateway Ref</th>
                  <th className="py-4 px-4">Created</th>
                  <th className="py-4 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 text-xs">
                {bookings.map((b) => (
                  <tr
                    key={b.id}
                    className="hover:bg-white/[0.04] transition-colors"
                    data-testid={`owner-booking-row-${b.booking_reference}`}
                  >
                    <td className="py-3.5 px-4 font-mono font-semibold text-[#FFD1E3] whitespace-nowrap">
                      {b.booking_reference}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-[#FFFDFE] block">
                        {b.primary_contact.fullName}
                      </span>
                      <span className="text-[11px] text-[#E8CBD8]/70">
                        {b.primary_contact.email}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-[#E8CBD8] whitespace-nowrap">
                      {b.destination_name}
                    </td>
                    <td className="py-3.5 px-4 max-w-[200px] truncate text-[#FFFDFE]" title={b.trip_title}>
                      {b.trip_title}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#E8CBD8] whitespace-nowrap">
                      {b.booking_type === "fixed_package" ? "Fixed Package" : "Custom Trip"}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#FFFDFE] whitespace-nowrap">
                      {b.departure_date}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-center text-[#FFFDFE]">
                      {b.traveller_count}
                    </td>
                    <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                      <span className="font-semibold text-[#FFD1E3] block">
                        {formatINR(b.total_amount)}
                      </span>
                      <span className="text-[10px] text-[#E8CBD8]/70 block">
                        {formatPaymentPlanLabel(b.payment_plan, b.advance_percent)}
                      </span>
                      {(b.amount_paid ?? 0) > 0 && (
                        <span className="text-[10px] text-emerald-200/85 block">
                          Paid: {formatINR(b.amount_paid ?? 0)}
                        </span>
                      )}
                      {(b.remaining_balance ?? 0) > 0 && (b.amount_paid ?? 0) > 0 && (
                        <span className="text-[10px] text-amber-200/85 block">
                          Due: {formatINR(b.remaining_balance ?? 0)}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-[#FFD1E3]">
                        {formatBookingStatusLabel(b.booking_status)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-mono uppercase border inline-block ${
                          isBookingFullyPaid(b.payment_status)
                            ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                            : isBookingPartiallyPaid(b.payment_status)
                              ? "bg-amber-500/15 border-amber-400/40 text-amber-200"
                              : b.payment_status === "failed"
                                ? "bg-rose-500/15 border-rose-400/40 text-rose-200"
                                : "bg-white/[0.06] border-white/15 text-[#E8CBD8]"
                        }`}
                      >
                        {b.payment_provider === "demo_mode" ? "[DEMO] " : ""}
                        {formatPaymentStatusLabel(b.payment_status)}
                      </span>
                      {(b.gateway_payment_id || b.gateway_order_id) && (
                        <span className="text-[10px] font-mono text-[#E8CBD8]/70 block mt-1">
                          {b.gateway_payment_id || b.gateway_order_id}
                        </span>
                      )}
                      {b.paid_at && (
                        <span className="text-[10px] font-mono text-emerald-200/80 block">
                          Paid {new Date(b.paid_at).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#E8CBD8]/75 whitespace-nowrap">
                      {new Date(b.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <Link
                        href={`/owner/bookings/${encodeURIComponent(b.id)}`}
                        className="px-3 py-1.5 rounded-full bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/35 border border-[#FF9FC7]/50 text-[11px] font-mono uppercase text-[#FFFDFE]"
                      >
                        Manage →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Responsive Stacked Cards */}
          <div className="lg:hidden space-y-4">
            {bookings.map((b) => (
              <article key={b.id} className="bento-card-glass p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-xs font-mono font-bold text-[#FF9FC7]">
                      {b.booking_reference}
                    </span>
                    <h2 className="font-semibold text-base text-[#FFFDFE] mt-0.5">
                      {b.primary_contact.fullName}
                    </h2>
                    <p className="text-xs text-[#E8CBD8]/75">
                      {b.destination_name} • {b.trip_title}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-mono uppercase bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-[#FFD1E3]">
                    {formatBookingStatusLabel(b.booking_status)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10 text-xs font-mono">
                  <div>
                    <span className="text-[#E8CBD8]/65 block text-[10px]">Travel</span>
                    <span>{b.departure_date} ({b.traveller_count} guests)</span>
                  </div>
                  <div>
                    <span className="text-[#E8CBD8]/65 block text-[10px]">Total / Payment</span>
                    <span className="text-[#FFD1E3] font-semibold block">
                      {formatINR(b.total_amount)} • {formatPaymentStatusLabel(b.payment_status)}
                    </span>
                    <span className="text-[10px] text-[#E8CBD8]/80 block">
                      {formatPaymentPlanLabel(b.payment_plan, b.advance_percent)} • Paid{" "}
                      {formatINR(b.amount_paid ?? 0)} • Bal {formatINR(b.remaining_balance ?? 0)}
                    </span>
                    {(b.gateway_payment_id || b.gateway_order_id) && (
                      <span className="text-[10px] text-[#E8CBD8]/75 block">
                        Ref: {b.gateway_payment_id || b.gateway_order_id}
                      </span>
                    )}
                    {b.paid_at && (
                      <span className="text-[10px] text-emerald-200/80 block">
                        Paid {new Date(b.paid_at).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                </div>

                <Link
                  href={`/owner/bookings/${encodeURIComponent(b.id)}`}
                  className="btn-tripora-cta w-full justify-center !py-2.5 !text-xs"
                >
                  Open Booking Details →
                </Link>
              </article>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function OwnerBookingsPage() {
  return (
    <OwnerPortalShell title="ALL BOOKINGS" activeNav="bookings">
      {({ onUnauthorized }) => (
        <Suspense
          fallback={
            <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
              Loading bookings ledger...
            </div>
          }
        >
          <OwnerBookingsTableContent onUnauthorized={onUnauthorized} />
        </Suspense>
      )}
    </OwnerPortalShell>
  );
}
