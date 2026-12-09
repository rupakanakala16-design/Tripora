"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  type CustomTripRequest,
  type OwnerBookingRecord,
  type OwnerDashboardMetrics,
  type PaymentTransactionRecord,
} from "@/lib/booking-types";
import OwnerPortalShell from "../components/OwnerPortalShell";

function OwnerOverviewContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [metrics, setMetrics] = useState<OwnerDashboardMetrics | null>(null);
  const [recentBookings, setRecentBookings] = useState<OwnerBookingRecord[]>([]);
  const [recentRequests, setRecentRequests] = useState<CustomTripRequest[]>([]);
  const [recentDemoTxns, setRecentDemoTxns] = useState<PaymentTransactionRecord[]>([]);
  const [source, setSource] = useState<"supabase" | "local">("local");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadOverview = async () => {
      try {
        const res = await fetch("/api/owner/overview", { cache: "no-store" });
        if (res.status === 401) {
          onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load overview");
        if (active) {
          setMetrics(json.metrics);
          setRecentBookings(Array.isArray(json.recentBookings) ? json.recentBookings : []);
          setRecentRequests(
            Array.isArray(json.recentCustomRequests) ? json.recentCustomRequests : []
          );
          setRecentDemoTxns(
            Array.isArray(json.recentDemoTransactions) ? json.recentDemoTransactions : []
          );
          setSource(json.source === "supabase" ? "supabase" : "local");
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load dashboard.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadOverview();
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  if (loading) {
    return (
      <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
        Loading live booking metrics from database...
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div className="bento-card-glass p-8 text-xs font-mono text-[#FFD1E3]">
        {error || "Metrics unavailable."}
      </div>
    );
  }

  const metricCards = [
    {
      label: "Total Bookings",
      value: metrics.totalBookings,
      note: "All recorded reservations",
      href: "/owner/bookings",
      accent: "text-[#FFFDFE]",
    },
    {
      label: "Pending Bookings",
      value: metrics.pendingBookings,
      note: "Awaiting owner review",
      href: "/owner/bookings?bookingStatus=awaiting_confirmation",
      accent: "text-[#FF9FC7]",
    },
    {
      label: "Confirmed Bookings",
      value: metrics.confirmedBookings,
      note: "Approved reservations",
      href: "/owner/bookings?bookingStatus=confirmed",
      accent: "text-[#FFD1E3]",
    },
    {
      label: "Cancelled Bookings",
      value: metrics.cancelledBookings,
      note: metrics.rejectedBookings > 0 ? `+ ${metrics.rejectedBookings} rejected` : "Policy cancellations",
      href: "/owner/bookings?bookingStatus=cancelled",
      accent: "text-[#E8CBD8]",
    },
    {
      label: "Custom Trip Requests",
      value: metrics.customTripRequests,
      note: `${metrics.pendingCustomRequests} needing quotation/review`,
      href: "/owner/custom-trips",
      accent: "text-[#FF9FC7]",
    },
    {
      label: "Payments Verified",
      value: metrics.paymentsVerified,
      note: "Settled transactions",
      href: "/owner/bookings?paymentStatus=verified",
      accent: "text-[#FFD1E3]",
    },
    {
      label: "Pending Payments",
      value: metrics.pendingPayments,
      note: "Not started or awaiting",
      href: "/owner/bookings?paymentStatus=not_started",
      accent: "text-[#FFFDFE]",
    },
    {
      label: "Real Revenue (Verified)",
      value: formatINR(metrics.realRevenueInr || 0),
      note: "Excludes demo gateway transactions",
      href: "/owner/bookings",
      accent: "text-emerald-300",
    },
    {
      label: "Demo Simulator Txns",
      value: metrics.demoTransactionsCount || 0,
      note: `Simulated volume: ${formatINR(metrics.demoVolumeInr || 0)} (not revenue)`,
      href: "#demo-transactions-section",
      accent: "text-[#7EEAE4]",
    },
  ];

  return (
    <div className="space-y-10">
      {/* Page Intro */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <div className="editorial-badge mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
            <span>CENTRAL OPERATIONS • {source === "supabase" ? "SUPABASE LIVE" : "LOCAL STORE"}</span>
          </div>
          <h1 className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight">
            Owner Booking Overview
          </h1>
          <p className="text-xs sm:text-sm text-[#E8CBD8]/80 mt-2 max-w-2xl">
            Real-time counts derived directly from recorded bookings and custom trip requests.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/owner/custom-trips"
            className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
          >
            Custom Quotes ({metrics.customTripRequests})
          </Link>
          <Link href="/owner/bookings" className="btn-tripora-cta !py-2.5 !px-5 !text-xs">
            Manage All Bookings →
          </Link>
        </div>
      </section>

      {/* 7 Required Live KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {metricCards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="bento-card-glass p-5 sm:p-6 hover:border-[#FF9FC7]/50 transition-all flex flex-col justify-between gap-3 group"
          >
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8]/75 group-hover:text-[#FF9FC7] transition-colors">
              {card.label}
            </span>
            <div className={`font-display font-extrabold text-3xl sm:text-4xl ${card.accent}`} data-testid={`metric-${card.label.toLowerCase().replace(/\s+/g, "-")}`}>
              {card.value}
            </div>
            <span className="text-[11px] font-mono text-[#E8CBD8]/65">{card.note}</span>
          </Link>
        ))}
      </section>

      {/* Recent Bookings & Custom Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bento-card-glass p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
              Recent Customer Bookings
            </h2>
            <Link
              href="/owner/bookings"
              className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
            >
              View All →
            </Link>
          </div>

          {recentBookings.length === 0 ? (
            <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
              No customer bookings have been submitted yet.
            </p>
          ) : (
            <div className="space-y-3">
              {recentBookings.map((b) => (
                <Link
                  key={b.id}
                  href={`/owner/bookings/${encodeURIComponent(b.id)}`}
                  className="block p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#FF9FC7]/40 transition-all"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono font-bold text-[#FF9FC7]">
                        {b.booking_reference}
                      </span>
                      <span className="text-xs text-[#E8CBD8]/75 ml-2">
                        • {b.primary_contact.fullName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/35 text-[#FFD1E3]">
                        {formatBookingStatusLabel(b.booking_status)}
                      </span>
                      <span className="text-xs font-mono font-semibold text-[#FFFDFE]">
                        {formatINR(b.total_amount)}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[11px] text-[#E8CBD8]/75">
                    <span>
                      {b.destination_name} — {b.trip_title}
                    </span>
                    <span className="font-mono">
                      {formatPaymentStatusLabel(b.payment_status)}
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bento-card-glass p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-white/10">
            <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
              Custom Trip Requests
            </h2>
            <Link
              href="/owner/custom-trips"
              className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
            >
              Manage Quotes →
            </Link>
          </div>

          {recentRequests.length === 0 ? (
            <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
              No custom trip requests yet.
            </p>
          ) : (
            <div className="space-y-3">
              {recentRequests.map((req) => (
                <Link
                  key={req.id}
                  href="/owner/custom-trips"
                  className="block p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7]">
                      {req.destination_name}
                    </span>
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/15 text-[#FFD1E3]">
                      {req.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  <h3 className="font-semibold text-sm text-[#FFFDFE] mt-1">
                    {req.title}
                  </h3>
                  <p className="text-[11px] font-mono text-[#E8CBD8]/75 mt-1">
                    {req.preferred_start_date} • {req.travelers_count} guests
                  </p>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Separate Demo Payment Transactions Ledger (Strictly Excluded from Real Revenue) */}
      <section
        id="demo-transactions-section"
        data-testid="owner-demo-transactions-section"
        className="bento-card-glass p-6 space-y-4 border-[#16B8B0]/35"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] block">
              STUDENT PROJECT SIMULATOR • EXCLUDED FROM REAL REVENUE TOTALS
            </span>
            <h2 className="font-display font-bold text-xl text-[#FFFDFE] mt-0.5">
              Demo Transactions Ledger ({metrics.demoTransactionsCount || 0})
            </h2>
          </div>
          <span className="px-3 py-1 rounded-full bg-[#16B8B0]/15 border border-[#16B8B0]/40 text-[11px] font-mono text-[#7EEAE4]">
            Simulated Settled Total: {formatINR(metrics.demoVolumeInr || 0)}
          </span>
        </div>

        {recentDemoTxns.length === 0 ? (
          <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
            No demo simulator transactions recorded yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7]">
                  <th className="py-3 px-3">Booking Ref</th>
                  <th className="py-3 px-3">Transaction Ref</th>
                  <th className="py-3 px-3">Method</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Indicator</th>
                  <th className="py-3 px-3">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono">
                {recentDemoTxns.map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/[0.04]">
                    <td className="py-3 px-3 text-[#FFD1E3] font-semibold whitespace-nowrap">
                      <Link
                        href={`/owner/bookings/${encodeURIComponent(tx.booking_id)}`}
                        className="hover:underline"
                      >
                        {tx.booking_reference}
                      </Link>
                      <span className="block text-[10px] text-[#E8CBD8]/60">
                        ID: {tx.booking_id.slice(0, 8)}...
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#FFFDFE] whitespace-nowrap">
                      {tx.order_id}
                      {tx.payment_id && (
                        <span className="block text-[10px] text-emerald-200/80">
                          {tx.payment_id}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-[#E8CBD8] whitespace-nowrap">
                      {formatPaymentMethodLabel(tx.payment_method)}
                    </td>
                    <td className="py-3 px-3 text-[#FFFDFE] font-bold whitespace-nowrap">
                      {formatINR(tx.amount_inr)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] uppercase border ${
                          tx.status === "verified"
                            ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                            : tx.status === "pending"
                              ? "bg-amber-500/15 border-amber-300/40 text-amber-200"
                              : "bg-rose-500/15 border-rose-400/40 text-rose-200"
                        }`}
                      >
                        {tx.failure_code === "USER_DROPPED" ? "USER_DROPPED" : tx.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-[#16B8B0]/15 border border-[#16B8B0]/40 text-[10px] text-[#7EEAE4]">
                        DEMO PAYMENT
                      </span>
                    </td>
                    <td className="py-3 px-3 text-[#E8CBD8]/75 whitespace-nowrap">
                      {new Date(tx.paid_at || tx.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function OwnerDashboardPage() {
  return (
    <OwnerPortalShell title="DASHBOARD" activeNav="overview">
      {({ onUnauthorized }) => <OwnerOverviewContent onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
