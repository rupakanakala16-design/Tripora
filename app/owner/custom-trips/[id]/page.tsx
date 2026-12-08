"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  formatCustomQuotationStatusLabel,
  formatINR,
  type CostBreakdownItem,
  type CustomTripRequest,
} from "@/lib/booking-types";
import type { ItineraryDay } from "@/lib/types";
import ItineraryDayCard from "../../../components/ItineraryDayCard";
import OwnerPortalShell from "../../../components/OwnerPortalShell";

const COST_CATEGORIES = [
  "Accommodation",
  "Transportation",
  "Activities & Sightseeing",
  "Guide & Other Services",
  "Additional Charges",
] as const;

function defaultValidityDate(days = 14): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function buildStarterCostRows(request: CustomTripRequest): CostBreakdownItem[] {
  if (request.quotation?.cost_breakdown?.length) {
    return request.quotation.cost_breakdown.map((item) => ({
      category: item.category || "Accommodation",
      label: item.label || "",
      amount: Number(item.amount) || 0,
    }));
  }
  return [
    {
      category: "Accommodation",
      label: request.accommodation_preference || "Boutique Luxury Suites",
      amount: 65000,
    },
    {
      category: "Transportation",
      label: request.transport_preference || "Private Chauffeur Transfers",
      amount: 22000,
    },
    {
      category: "Activities & Sightseeing",
      label: request.activities_summary || "Curated Excursions & Entry Passes",
      amount: 18000,
    },
    {
      category: "Guide & Other Services",
      label: "Dedicated Concierge & Local Guide",
      amount: 9500,
    },
    {
      category: "Additional Charges",
      label: "Local Permits & Logistics Support",
      amount: 3500,
    },
  ];
}

function OwnerQuotationBuilderContent({
  onUnauthorized,
}: {
  onUnauthorized: () => void;
}) {
  const params = useParams<{ id: string }>();
  const requestId = params?.id || "";

  const [requestData, setRequestData] = useState<CustomTripRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [savingAction, setSavingAction] = useState<"save_draft" | "send" | "review" | null>(null);

  // Builder form state
  const [quoteTitle, setQuoteTitle] = useState("");
  const [travellersCount, setTravellersCount] = useState(2);
  const [costRows, setCostRows] = useState<CostBreakdownItem[]>([]);
  const [discountAmount, setDiscountAmount] = useState("0");
  const [taxRatePercent, setTaxRatePercent] = useState("5");
  const [validUntilDate, setValidUntilDate] = useState(() => defaultValidityDate(14));
  const [paymentTerms, setPaymentTerms] = useState(
    "40% deposit upon acceptance; 60% balance due 21 days prior to departure."
  );
  const [ownerNotes, setOwnerNotes] = useState("");
  const [inclusionsText, setInclusionsText] = useState("");
  const [exclusionsText, setExclusionsText] = useState("");
  const [proposedItinerary, setProposedItinerary] = useState<ItineraryDay[]>([]);

  const hydrateFromRequest = (loaded: CustomTripRequest) => {
    setRequestData(loaded);
    const q = loaded.quotation;
    setQuoteTitle(q?.title || `${loaded.title} — Concierge Quotation`);
    setTravellersCount(q?.travellers_count || loaded.travelers_count || 2);
    setCostRows(buildStarterCostRows(loaded));
    setDiscountAmount(String(q?.discount_amount ?? 0));
    setTaxRatePercent(String(q?.tax_rate_percent ?? 5));
    setValidUntilDate(
      q?.valid_until ? q.valid_until.slice(0, 10) : defaultValidityDate(14)
    );
    setPaymentTerms(
      q?.payment_terms ||
        "40% deposit upon acceptance; 60% balance due 21 days prior to departure."
    );
    setOwnerNotes(q?.owner_notes || "");
    setInclusionsText(
      (q?.inclusions?.length
        ? q.inclusions
        : [
            "Private airport and intercity ground transfers",
            "Daily artisanal breakfast & concierge coordination",
            "All guided entry permits listed in quotation",
          ]
      ).join("\n")
    );
    setExclusionsText(
      (q?.exclusions?.length
        ? q.exclusions
        : [
            "International airfare unless explicitly added",
            "Personal expenses & discretionary gratuities",
          ]
      ).join("\n")
    );
    const initialDays =
      q?.proposed_itinerary?.length
        ? q.proposed_itinerary
        : loaded.itinerary?.days?.length
          ? loaded.itinerary.days
          : [];
    setProposedItinerary(initialDays.map((d) => ({ ...d })));
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      if (!requestId) return;
      try {
        const res = await fetch(`/api/owner/custom-trips/${encodeURIComponent(requestId)}`, {
          cache: "no-store",
        });
        if (res.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load custom trip dossier.");
        if (active && json.request) {
          hydrateFromRequest(json.request as CustomTripRequest);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load custom trip dossier.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [requestId, onUnauthorized]);

  const liveSummary = useMemo(() => {
    const subtotal = costRows.reduce(
      (sum, row) => sum + Math.max(0, Math.round(Number(row.amount) || 0)),
      0
    );
    const discount = Math.min(subtotal, Math.max(0, Math.round(Number(discountAmount) || 0)));
    const rate = Math.max(0, Math.min(30, Number(taxRatePercent) || 0));
    const taxable = Math.max(0, subtotal - discount);
    const tax = Math.round((taxable * rate) / 100);
    const total = taxable + tax;
    const count = Math.max(1, Number(travellersCount) || 1);
    const perPerson = Math.round(total / count);
    return { subtotal, discount, rate, tax, total, perPerson };
  }, [costRows, discountAmount, taxRatePercent, travellersCount]);

  const handleMarkUnderReview = async () => {
    if (!requestData) return;
    setSavingAction("review");
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/owner/custom-trips/${encodeURIComponent(requestData.id)}`, {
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
        setError(json.error || "Unable to mark under review.");
        return;
      }
      hydrateFromRequest(json.request as CustomTripRequest);
      setStatusMsg("Request marked as Under Review.");
    } catch {
      setError("Network error updating request status.");
    } finally {
      setSavingAction(null);
    }
  };

  const handleSubmitQuotation = async (action: "save_draft" | "send") => {
    if (!requestData) return;
    setSavingAction(action);
    setError(null);
    setStatusMsg(null);

    try {
      const cleanedRows = costRows.filter((r) => r.label.trim().length > 0 && Number(r.amount) >= 0);
      if (cleanedRows.length === 0) {
        setError("Please include at least one itemized cost line.");
        setSavingAction(null);
        return;
      }

      const inclusions = inclusionsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const exclusions = exclusionsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await fetch(
        `/api/owner/custom-trips/${encodeURIComponent(requestData.id)}/quote`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            title: quoteTitle.trim(),
            travellersCount,
            taxRatePercent: Number(taxRatePercent) || 0,
            costBreakdown: cleanedRows,
            discountAmount: Number(discountAmount) || 0,
            validUntilDate,
            paymentTerms: paymentTerms.trim(),
            ownerNotes: ownerNotes.trim(),
            inclusions,
            exclusions,
            proposedItinerary,
          }),
        }
      );

      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Unable to save quotation.");
        return;
      }

      hydrateFromRequest(json.request as CustomTripRequest);
      setStatusMsg(
        action === "save_draft"
          ? "Quotation draft saved privately (not visible to customer until sent)."
          : `Quotation v${json.quotation?.version || 1} sent to customer!`
      );
    } catch {
      setError("Network error saving quotation.");
    } finally {
      setSavingAction(null);
    }
  };

  const isLockedBooked = requestData?.status === "booked";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/owner/custom-trips"
          className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
        >
          ← Back to Custom Trip Requests
        </Link>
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
          Loading customer request dossier...
        </div>
      ) : !requestData ? (
        <div className="bento-card-glass p-10 text-center space-y-3">
          <h1 className="font-display font-bold text-2xl text-[#FFFDFE]">
            Custom Trip Request Not Found
          </h1>
          <Link href="/owner/custom-trips" className="btn-tripora-cta inline-flex !py-2.5 !px-6 !text-xs">
            Return to Queue →
          </Link>
        </div>
      ) : (
        <>
          {/* Dossier Header */}
          <section className="bento-card-glass p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                  {requestData.destination_name}
                </span>
                {requestData.request_reference && (
                  <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-white/[0.06] border border-white/15 text-[#E8CBD8]">
                    {requestData.request_reference}
                  </span>
                )}
                <span className="text-[10px] font-mono px-2.5 py-0.5 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-[#FFD1E3] uppercase">
                  {formatCustomQuotationStatusLabel(requestData.status)}
                </span>
                {requestData.quotation?.version ? (
                  <span className="text-[10px] font-mono text-[#E8CBD8]/75">
                    Version v{requestData.quotation.version}
                  </span>
                ) : null}
              </div>
              <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE] mt-1">
                {requestData.title}
              </h1>
              <p className="text-xs font-mono text-[#E8CBD8]/80 mt-1">
                {requestData.preferred_start_date} → {requestData.preferred_end_date} (
                {requestData.days_count || 4} days) • {requestData.travelers_count} Travellers
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {requestData.status === "submitted" && (
                <button
                  type="button"
                  disabled={savingAction !== null}
                  onClick={() => void handleMarkUnderReview()}
                  className="px-4 py-2.5 rounded-full bg-purple-400/20 hover:bg-purple-400/30 border border-purple-300/45 text-xs font-mono text-purple-100"
                >
                  {savingAction === "review" ? "Updating..." : "Mark Under Review"}
                </button>
              )}
              {requestData.quotation && (
                <div className="text-right px-4 py-2 rounded-2xl bg-black/40 border border-white/10">
                  <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/65 block">
                    Current Saved Quote ({formatCustomQuotationStatusLabel(requestData.quotation.status)})
                  </span>
                  <span className="font-display font-bold text-lg text-[#FFD1E3]">
                    {formatINR(requestData.quotation.agreed_price)}
                  </span>
                </div>
              )}
            </div>
          </section>

          {isLockedBooked && (
            <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-xs font-mono text-emerald-100">
              This custom trip has already been booked by the customer. Quotation pricing is permanently locked to preserve the booking snapshot.
            </div>
          )}

          {(requestData.change_request_message ||
            requestData.quotation?.customer_change_message) && (
            <div className="p-5 rounded-2xl bg-amber-400/15 border border-amber-300/45 text-xs text-amber-100 space-y-1">
              <span className="font-mono uppercase text-[10px] text-amber-200 block">
                Customer Change Request Message
              </span>
              <p className="text-sm font-medium">
                &ldquo;
                {requestData.change_request_message ||
                  requestData.quotation?.customer_change_message}
                &rdquo;
              </p>
            </div>
          )}

          {/* Customer Requirements Card */}
          <section className="bento-card-glass p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 text-xs">
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Customer Contact
              </span>
              <p className="text-[#FFFDFE] font-semibold mt-1">
                {requestData.contact_name || "Guest Traveller"}
              </p>
              <p className="font-mono text-[#E8CBD8]/80 mt-0.5">
                {requestData.contact_email || "Not provided"}
              </p>
              <p className="font-mono text-[#E8CBD8]/80">
                {requestData.contact_phone || "Not provided"}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Stay &amp; Transport Preferences
              </span>
              <p className="text-[#FFFDFE] mt-1">
                Stay: {requestData.accommodation_preference || "Concierge Curated"}
              </p>
              <p className="text-[#E8CBD8]/85 mt-0.5">
                Transport: {requestData.transport_preference || "Private Transfers"}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Activities &amp; Mood
              </span>
              <p className="text-[#FFFDFE] mt-1">
                {requestData.activities_summary || "Standard destination highlights"}
              </p>
              <p className="text-[#E8CBD8]/75 mt-0.5">Mood: {requestData.travel_mood}</p>
            </div>
            <div>
              <span className="text-[10px] font-mono uppercase text-[#FF9FC7] block">
                Budget &amp; Notes
              </span>
              <p className="text-[#FFFDFE] font-mono mt-1">
                Est. Budget:{" "}
                {requestData.estimated_budget
                  ? formatINR(requestData.estimated_budget)
                  : "Flexible"}
              </p>
              <p className="text-[#E8CBD8]/80 mt-0.5">
                {requestData.special_notes || "No special requirements."}
              </p>
            </div>
          </section>

          {/* Main Builder Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-6">
              {/* Metadata & Terms */}
              <div className="bento-card-glass p-6 space-y-4">
                <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                  Quotation Details &amp; Terms
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 text-xs">
                  <div className="sm:col-span-6">
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Quotation Title
                    </label>
                    <input
                      type="text"
                      disabled={isLockedBooked}
                      value={quoteTitle}
                      onChange={(e) => setQuoteTitle(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Travellers
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      disabled={isLockedBooked}
                      value={travellersCount}
                      onChange={(e) =>
                        setTravellersCount(Math.max(1, Number(e.target.value) || 1))
                      }
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE] font-mono"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Valid Until Date
                    </label>
                    <input
                      type="date"
                      disabled={isLockedBooked}
                      value={validUntilDate}
                      onChange={(e) => setValidUntilDate(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3 py-2.5 text-[#FFFDFE] font-mono"
                    />
                  </div>
                  <div className="sm:col-span-12">
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Payment Terms
                    </label>
                    <input
                      type="text"
                      disabled={isLockedBooked}
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
                    />
                  </div>
                  <div className="sm:col-span-12">
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Owner Notes to Customer
                    </label>
                    <textarea
                      rows={2}
                      disabled={isLockedBooked}
                      value={ownerNotes}
                      onChange={(e) => setOwnerNotes(e.target.value)}
                      placeholder="Notes on room upgrades, private transfers, peak-season holds, or response to change requests..."
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
                    />
                  </div>
                </div>
              </div>

              {/* Itemized Cost Rows */}
              <div className="bento-card-glass p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                    Itemized Quotation Costs (INR)
                  </h2>
                  {!isLockedBooked && (
                    <button
                      type="button"
                      onClick={() =>
                        setCostRows((prev) => [
                          ...prev,
                          {
                            category: "Additional Charges",
                            label: "",
                            amount: 0,
                          },
                        ])
                      }
                      className="px-3.5 py-1.5 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-xs font-mono text-[#FFD1E3]"
                    >
                      + Add Cost Line
                    </button>
                  )}
                </div>

                <div className="space-y-3 text-xs">
                  {costRows.map((row, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center p-3 rounded-xl bg-white/[0.03] border border-white/10"
                    >
                      <div className="sm:col-span-4">
                        <select
                          disabled={isLockedBooked}
                          value={row.category}
                          onChange={(e) => {
                            const next = [...costRows];
                            next[idx] = { ...row, category: e.target.value };
                            setCostRows(next);
                          }}
                          className="w-full rounded-lg bg-black/50 border border-white/20 px-2.5 py-2 text-[#FFFDFE]"
                        >
                          {COST_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat} className="bg-[#1c0f1e]">
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          disabled={isLockedBooked}
                          value={row.label}
                          onChange={(e) => {
                            const next = [...costRows];
                            next[idx] = { ...row, label: e.target.value };
                            setCostRows(next);
                          }}
                          placeholder="Line item description"
                          className="w-full rounded-lg bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          min={0}
                          disabled={isLockedBooked}
                          value={row.amount}
                          onChange={(e) => {
                            const next = [...costRows];
                            next[idx] = { ...row, amount: Number(e.target.value) || 0 };
                            setCostRows(next);
                          }}
                          className="w-full rounded-lg bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE] font-mono"
                        />
                      </div>
                      <div className="sm:col-span-1 text-right">
                        {!isLockedBooked && costRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCostRows((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-rose-300 hover:text-rose-200 font-mono text-xs px-2 py-1"
                            aria-label="Remove cost line"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-white/10 text-xs">
                  <div>
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Discount Amount (INR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={isLockedBooked}
                      value={discountAmount}
                      onChange={(e) => setDiscountAmount(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-mono uppercase text-[#E8CBD8] mb-1">
                      Tax / GST Rate (%)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      step="0.5"
                      disabled={isLockedBooked}
                      value={taxRatePercent}
                      onChange={(e) => setTaxRatePercent(e.target.value)}
                      className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE] font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Inclusions & Exclusions */}
              <div className="bento-card-glass p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-mono uppercase text-[#FF9FC7] mb-1.5">
                    Inclusions (One Per Line)
                  </label>
                  <textarea
                    rows={4}
                    disabled={isLockedBooked}
                    value={inclusionsText}
                    onChange={(e) => setInclusionsText(e.target.value)}
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
                  />
                </div>
                <div>
                  <label className="block font-mono uppercase text-[#E8CBD8]/75 mb-1.5">
                    Exclusions (One Per Line)
                  </label>
                  <textarea
                    rows={4}
                    disabled={isLockedBooked}
                    value={exclusionsText}
                    onChange={(e) => setExclusionsText(e.target.value)}
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-[#FFFDFE]"
                  />
                </div>
              </div>

              {/* Proposed Itinerary Editor */}
              <div className="bento-card-glass p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
                    Proposed Day-Wise Itinerary ({proposedItinerary.length} Days)
                  </h2>
                  {!isLockedBooked && (
                    <button
                      type="button"
                      onClick={() =>
                        setProposedItinerary((prev) => [
                          ...prev,
                          {
                            day: prev.length + 1,
                            title: `Day ${prev.length + 1} Curated Experience`,
                            timeOfDay: "Golden Hour",
                            activity: "Morning guided exploration & twilight private transfer",
                            atmosphere: "Curated luxury pacing & boutique ambiance",
                            photoTip: "Soft warm light 30 minutes prior to sunset",
                          },
                        ])
                      }
                      className="px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/15 text-xs font-mono text-[#FFD1E3]"
                    >
                      + Add Day
                    </button>
                  )}
                </div>

                <div className="space-y-4">
                  {proposedItinerary.map((day, idx) => (
                    <div
                      key={idx}
                      className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono uppercase text-[#FF9FC7]">
                          Day {day.day}
                        </span>
                        {!isLockedBooked && proposedItinerary.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setProposedItinerary((prev) =>
                                prev
                                  .filter((_, i) => i !== idx)
                                  .map((d, n) => ({ ...d, day: n + 1 }))
                              )
                            }
                            className="text-rose-300 text-[11px] font-mono"
                          >
                            Remove Day
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        disabled={isLockedBooked}
                        value={day.title}
                        onChange={(e) => {
                          const next = [...proposedItinerary];
                          next[idx] = { ...day, title: e.target.value };
                          setProposedItinerary(next);
                        }}
                        placeholder="Day title"
                        className="w-full rounded-lg bg-black/50 border border-white/20 px-3 py-2 text-[#FFFDFE] font-medium"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          disabled={isLockedBooked}
                          value={day.timeOfDay || ""}
                          onChange={(e) => {
                            const next = [...proposedItinerary];
                            next[idx] = { ...day, timeOfDay: e.target.value };
                            setProposedItinerary(next);
                          }}
                          placeholder="Time window (e.g. Dawn, Golden Hour)"
                          className="rounded-lg bg-black/50 border border-white/20 px-3 py-1.5 text-[#E8CBD8]"
                        />
                        <input
                          type="text"
                          disabled={isLockedBooked}
                          value={day.atmosphere || ""}
                          onChange={(e) => {
                            const next = [...proposedItinerary];
                            next[idx] = { ...day, atmosphere: e.target.value };
                            setProposedItinerary(next);
                          }}
                          placeholder="Atmosphere & stay pace"
                          className="rounded-lg bg-black/50 border border-white/20 px-3 py-1.5 text-[#E8CBD8]"
                        />
                        <input
                          type="text"
                          disabled={isLockedBooked}
                          value={day.activity || ""}
                          onChange={(e) => {
                            const next = [...proposedItinerary];
                            next[idx] = { ...day, activity: e.target.value };
                            setProposedItinerary(next);
                          }}
                          placeholder="Primary planned activity"
                          className="rounded-lg bg-black/50 border border-white/20 px-3 py-1.5 text-[#E8CBD8]"
                        />
                        <input
                          type="text"
                          disabled={isLockedBooked}
                          value={day.photoTip || ""}
                          onChange={(e) => {
                            const next = [...proposedItinerary];
                            next[idx] = { ...day, photoTip: e.target.value };
                            setProposedItinerary(next);
                          }}
                          placeholder="Photography / concierge note"
                          className="rounded-lg bg-black/50 border border-white/20 px-3 py-1.5 text-[#E8CBD8]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Sticky Summary & Actions */}
            <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-8">
              <div className="bento-card-glass p-6 border-[#FF9FC7]/35 space-y-4">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                  LIVE QUOTATION SUMMARY
                </span>
                <div className="space-y-2 text-xs font-mono border-b border-white/10 pb-4">
                  <div className="flex justify-between">
                    <span className="text-[#E8CBD8]/75">Items Subtotal</span>
                    <span className="text-[#FFFDFE]">{formatINR(liveSummary.subtotal)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#E8CBD8]/75">Discount</span>
                    <span className="text-[#FF9FC7]">−{formatINR(liveSummary.discount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#E8CBD8]/75">GST ({liveSummary.rate}%)</span>
                    <span className="text-[#FFFDFE]">{formatINR(liveSummary.tax)}</span>
                  </div>
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase text-[#E8CBD8]/70 block">
                    Total Quotation Price
                  </span>
                  <span className="font-display font-extrabold text-3xl text-[#FFD1E3]">
                    {formatINR(liveSummary.total)}
                  </span>
                  <span className="text-xs font-mono text-[#FF9FC7] block mt-1">
                    {formatINR(liveSummary.perPerson)} / traveller ({travellersCount})
                  </span>
                </div>

                {!isLockedBooked && (
                  <div className="space-y-2.5 pt-2">
                    <button
                      type="button"
                      disabled={savingAction !== null}
                      onClick={() => void handleSubmitQuotation("send")}
                      className="btn-tripora-cta w-full justify-center !py-3 !text-xs"
                    >
                      {savingAction === "send"
                        ? "Sending Quotation..."
                        : requestData.quotation
                          ? "Update & Send Quotation →"
                          : "Send Quotation to Customer →"}
                    </button>
                    <button
                      type="button"
                      disabled={savingAction !== null}
                      onClick={() => void handleSubmitQuotation("save_draft")}
                      className="w-full py-2.5 px-4 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-xs font-mono uppercase text-[#FFD1E3]"
                    >
                      {savingAction === "save_draft" ? "Saving Draft..." : "Save Private Draft"}
                    </button>
                  </div>
                )}
              </div>

              {/* Customer Original Itinerary Preview */}
              {requestData.itinerary?.days && requestData.itinerary.days.length > 0 && (
                <div className="bento-card-glass p-5 space-y-3">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-[#E8CBD8]/75 block">
                    Customer Initial Outline
                  </span>
                  <div className="space-y-2">
                    {requestData.itinerary.days.slice(0, 3).map((d) => (
                      <ItineraryDayCard
                        key={d.day}
                        destinationId={requestData.destination_id}
                        destinationName={requestData.destination_name}
                        day={d}
                        compact
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Audit Events Log */}
              <div className="bento-card-glass p-5 space-y-3">
                <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
                  Quotation Audit Log ({requestData.events?.length || 0})
                </span>
                {requestData.events && requestData.events.length > 0 ? (
                  <div className="space-y-2 text-[11px]">
                    {requestData.events.map((ev) => (
                      <div
                        key={ev.id}
                        className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10"
                      >
                        <div className="flex justify-between gap-2 font-mono text-[10px] text-[#FF9FC7]">
                          <span>
                            {ev.actor_type.toUpperCase()} • {ev.event_type}
                          </span>
                          <span className="text-[#E8CBD8]/60">
                            {new Date(ev.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="text-[#FFFDFE] mt-0.5">{ev.summary}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#E8CBD8]/65">No audit events recorded yet.</p>
                )}
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}

export default function OwnerQuotationDetailPage() {
  return (
    <OwnerPortalShell title="QUOTATION BUILDER" activeNav="custom-trips">
      {({ onUnauthorized }) => <OwnerQuotationBuilderContent onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
