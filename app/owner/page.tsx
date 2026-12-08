"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentStatusLabel,
  type CustomTripRequest,
  type OwnerBookingRecord,
  type OwnerDashboardMetrics,
} from "@/lib/booking-types";
import OwnerPortalShell from "../components/OwnerPortalShell";

function OwnerOverviewContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [metrics, setMetrics] = useState<OwnerDashboardMetrics | null>(null);
  const [recentBookings, setRecentBookings] = useState<OwnerBookingRecord[]>([]);
  const [recentRequests, setRecentRequests] = useState<CustomTripRequest[]>([]);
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
