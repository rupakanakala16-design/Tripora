"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatCustomQuotationStatusLabel,
  formatINR,
  type CustomTripRequest,
} from "@/lib/booking-types";
import { INITIAL_DESTINATIONS } from "@/lib/destinations";
import OwnerPortalShell from "../../components/OwnerPortalShell";

const STATUS_FILTER_OPTIONS = [
  { value: "all", label: "All Statuses" },
  { value: "submitted", label: "Submitted" },
  { value: "under_review", label: "Under Review" },
  { value: "draft", label: "Draft Quote" },
  { value: "sent", label: "Quotation Sent" },
  { value: "change_requested", label: "Change Requested" },
  { value: "accepted", label: "Accepted" },
  { value: "declined", label: "Declined" },
  { value: "expired", label: "Expired" },
  { value: "booked", label: "Booked" },
];

function getStatusPillClass(status: string): string {
  switch (status) {
    case "accepted":
    case "booked":
      return "bg-emerald-500/15 border-emerald-400/40 text-emerald-200";
    case "sent":
    case "quoted":
    case "owner_approved":
      return "bg-[#FF9FC7]/15 border-[#FF9FC7]/50 text-[#FFD1E3]";
    case "change_requested":
      return "bg-amber-400/15 border-amber-300/45 text-amber-200";
    case "declined":
    case "rejected":
    case "expired":
      return "bg-rose-500/15 border-rose-400/40 text-rose-200";
    case "under_review":
      return "bg-purple-400/15 border-purple-300/40 text-purple-200";
    default:
      return "bg-white/[0.06] border-white/15 text-[#FFD1E3]";
  }
}

function OwnerCustomTripsContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [requests, setRequests] = useState<CustomTripRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [destinationFilter, setDestinationFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "travel_asc">("newest");
  const [refreshTick, setRefreshTick] = useState(0);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const loadFiltered = async () => {
      try {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (statusFilter !== "all") params.set("status", statusFilter);
        if (destinationFilter !== "all") params.set("destination", destinationFilter);
        params.set("sort", sortOrder);

        const res = await fetch(`/api/owner/custom-trips?${params.toString()}`, {
          cache: "no-store",
        });
        if (res.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load custom trip requests");
        if (active) {
          setRequests(Array.isArray(json.requests) ? json.requests : []);
          setError(null);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load custom trip requests.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadFiltered();
    return () => {
      active = false;
    };
  }, [searchQuery, statusFilter, destinationFilter, sortOrder, refreshTick, onUnauthorized]);

  const handleMarkUnderReview = async (reqId: string) => {
    setUpdatingId(reqId);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/owner/custom-trips/${encodeURIComponent(reqId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "mark_under_review" }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to mark request under review.");
        return;
      }
      setStatusMsg(`Marked request ${json.request?.request_reference || reqId.slice(0, 8)} as Under Review.`);
      setRefreshTick((t) => t + 1);
    } catch {
      setError("Network error updating request status.");
    } finally {
      setUpdatingId(null);
    }
  };

  const pendingActionCount = requests.filter(
    (r) => r.status === "submitted" || r.status === "under_review" || r.status === "change_requested"
  ).length;
  const quotedOrDraftCount = requests.filter(
    (r) => r.status === "draft" || r.status === "sent" || r.status === "quoted"
  ).length;
  const acceptedOrBookedCount = requests.filter(
    (r) => r.status === "accepted" || r.status === "booked"
  ).length;

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
            CUSTOM TRIP CONCIERGE DESK
          </span>
          <h1 className="font-display font-extrabold text-3xl text-[#FFFDFE] mt-1">
            Custom Trip Requests &amp; Quotations ({requests.length})
          </h1>
          <p className="text-xs text-[#E8CBD8]/75 mt-1">
            Review bespoke trip requests, build itemized drafts, respond to change requests, and issue immutable owner quotations.
          </p>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bento-card-glass p-4">
          <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/65 block">
            Matching Requests
          </span>
          <span className="font-display font-extrabold text-2xl text-[#FFFDFE] mt-1 block">
            {requests.length}
          </span>
        </div>
        <div className="bento-card-glass p-4">
          <span className="text-[10px] font-mono uppercase text-amber-200/80 block">
            Needs Owner Action
          </span>
          <span className="font-display font-extrabold text-2xl text-amber-200 mt-1 block">
            {pendingActionCount}
          </span>
        </div>
        <div className="bento-card-glass p-4">
          <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
            Drafts &amp; Active Quotes
          </span>
          <span className="font-display font-extrabold text-2xl text-[#FFD1E3] mt-1 block">
            {quotedOrDraftCount}
          </span>
        </div>
        <div className="bento-card-glass p-4">
          <span className="text-[10px] font-mono uppercase text-emerald-300 block">
            Accepted &amp; Booked
          </span>
          <span className="font-display font-extrabold text-2xl text-emerald-200 mt-1 block">
            {acceptedOrBookedCount}
          </span>
        </div>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="bento-card-glass p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
        <div className="lg:col-span-4">
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8]/75 mb-1">
            Search Reference / Customer / Destination
          </label>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="CTQ-2026..., customer name, Kyoto..."
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-xs text-[#FFFDFE] placeholder-zinc-500"
          />
        </div>
        <div className="lg:col-span-3">
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8]/75 mb-1">
            Status
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-xs text-[#FFFDFE]"
          >
            {STATUS_FILTER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#1c0f1e]">
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-3">
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8]/75 mb-1">
            Destination
          </label>
          <select
            value={destinationFilter}
            onChange={(e) => setDestinationFilter(e.target.value)}
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-xs text-[#FFFDFE]"
          >
            <option value="all" className="bg-[#1c0f1e]">
              All Destinations
            </option>
            {INITIAL_DESTINATIONS.map((d) => (
              <option key={d.id} value={d.id} className="bg-[#1c0f1e]">
                {d.name}
              </option>
            ))}
          </select>
        </div>
        <div className="lg:col-span-2">
          <label className="block text-[10px] font-mono uppercase text-[#E8CBD8]/75 mb-1">
            Sort Order
          </label>
          <select
            value={sortOrder}
            onChange={(e) =>
              setSortOrder(e.target.value as "newest" | "oldest" | "travel_asc")
            }
            className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-xs text-[#FFFDFE]"
          >
            <option value="newest" className="bg-[#1c0f1e]">
              Newest First
            </option>
            <option value="oldest" className="bg-[#1c0f1e]">
              Oldest First
            </option>
            <option value="travel_asc" className="bg-[#1c0f1e]">
              Earliest Travel Date
            </option>
          </select>
        </div>
      </div>

      {statusMsg && (
        <div className="p-4 rounded-2xl bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]">
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="p-4 rounded-2xl bg-[#FF6FAE]/20 border border-[#FF6FAE]/50 text-xs font-mono text-[#FFD1E3]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
          Loading custom trip requests...
        </div>
      ) : requests.length === 0 ? (
        <div className="bento-card-glass p-12 text-center space-y-2">
          <p className="text-sm font-mono text-[#E8CBD8]">
            No custom trip requests match your current filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
              setDestinationFilter("all");
            }}
            className="text-xs font-mono text-[#FF9FC7] underline"
          >
            Clear Filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => (
            <article
              key={req.id}
              data-testid={`owner-custom-request-${req.id}`}
              className="bento-card-glass p-6 space-y-4"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                      {req.destination_name}
                    </span>
                    {req.request_reference && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/15 text-[#E8CBD8]">
                        {req.request_reference}
                      </span>
                    )}
                    <span
                      className={`text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full border ${getStatusPillClass(
                        req.status
                      )}`}
                    >
                      {formatCustomQuotationStatusLabel(req.status)}
                    </span>
                    {req.quotation?.version ? (
                      <span className="text-[10px] font-mono text-[#E8CBD8]/70">
                        Quote v{req.quotation.version}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                    {req.title}
                  </h2>
                  <p className="text-xs font-mono text-[#E8CBD8]/80">
                    {req.contact_name || "Guest Traveller"}{" "}
                    {req.contact_email ? `(${req.contact_email})` : ""} •{" "}
                    {req.preferred_start_date} → {req.preferred_end_date} ({req.days_count || 4}d) •{" "}
                    {req.travelers_count} Travellers
                  </p>
                  <p className="text-[11px] text-[#E8CBD8]/70">
                    Stay: {req.accommodation_preference || "Concierge Curated"} • Transport:{" "}
                    {req.transport_preference || "Private Transfers"}
                    {req.estimated_budget ? ` • Est. Budget: ${formatINR(req.estimated_budget)}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 self-start lg:self-auto">
                  {req.quotation && (
                    <div className="text-right mr-2">
                      <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/65 block">
                        {req.quotation.status === "draft" ? "Draft Total" : "Quoted Total"}
                      </span>
                      <span className="font-display font-extrabold text-xl text-[#FFD1E3]">
                        {formatINR(req.quotation.agreed_price)}
                      </span>
                    </div>
                  )}

                  {req.status === "submitted" && (
                    <button
                      type="button"
                      disabled={updatingId === req.id}
                      onClick={() => void handleMarkUnderReview(req.id)}
                      className="px-4 py-2 rounded-full bg-purple-400/15 hover:bg-purple-400/25 border border-purple-300/40 text-xs font-mono text-purple-200"
                    >
                      {updatingId === req.id ? "Updating..." : "Mark Under Review"}
                    </button>
                  )}

                  <Link
                    href={`/owner/custom-trips/${encodeURIComponent(req.id)}`}
                    className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
                  >
                    {req.quotation ? "Open Quotation Builder →" : "Review & Build Quote →"}
                  </Link>
                </div>
              </div>

              {(req.status === "change_requested" || req.quotation?.status === "change_requested") &&
                (req.change_request_message || req.quotation?.customer_change_message) && (
                  <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-300/35 text-xs text-amber-100">
                    <span className="font-mono uppercase text-[10px] text-amber-200 mr-2">
                      Customer Requested Changes:
                    </span>
                    &ldquo;{req.change_request_message || req.quotation?.customer_change_message}&rdquo;
                  </div>
                )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

export default function OwnerCustomTripsPage() {
  return (
    <OwnerPortalShell title="CUSTOM REQUESTS" activeNav="custom-trips">
      {({ onUnauthorized }) => <OwnerCustomTripsContent onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
