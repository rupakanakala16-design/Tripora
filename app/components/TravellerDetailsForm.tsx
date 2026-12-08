"use client";

import React from "react";

export interface TravellerFormState {
  fullName: string;
  email: string;
  phone: string;
  travellerCount: number;
  additionalTravellers: string[];
  bookingNotes: string;
}

interface TravellerDetailsFormProps {
  value: TravellerFormState;
  onChange: (next: TravellerFormState) => void;
  maxTravellers: number;
  fieldErrors?: Record<string, string>;
  lockTravellerCount?: boolean;
}

export default function TravellerDetailsForm({
  value,
  onChange,
  maxTravellers,
  fieldErrors = {},
  lockTravellerCount = false,
}: TravellerDetailsFormProps) {
  const handleCountChange = (nextCountRaw: number) => {
    const nextCount = Math.max(1, Math.min(maxTravellers, nextCountRaw));
    const additional = [...value.additionalTravellers];
    while (additional.length < nextCount - 1) {
      additional.push("");
    }
    onChange({
      ...value,
      travellerCount: nextCount,
      additionalTravellers: additional.slice(0, Math.max(0, nextCount - 1)),
    });
  };

  return (
    <div id="traveller-details-form" className="bento-card-glass p-6 sm:p-7 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
            PASSENGER MANIFEST
          </span>
          <h2 className="font-display font-bold text-xl text-[#FFFDFE]">
            Traveller Details
          </h2>
        </div>
        <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-white/[0.05] border border-white/15 text-[#E8CBD8]">
          Guest Checkout (No Login Required)
        </span>
      </div>

      {/* Primary Contact Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
            Primary Traveller Full Name *
          </label>
          <input
            type="text"
            value={value.fullName}
            onChange={(e) => onChange({ ...value, fullName: e.target.value })}
            placeholder="e.g. Aarav Sharma"
            className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
          />
          {fieldErrors.fullName && (
            <p className="text-xs text-[#FF9FC7] mt-1 font-mono">{fieldErrors.fullName}</p>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
            Email Address *
          </label>
          <input
            type="email"
            value={value.email}
            onChange={(e) => onChange({ ...value, email: e.target.value })}
            placeholder="aarav@example.com"
            className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
          />
          {fieldErrors.email && (
            <p className="text-xs text-[#FF9FC7] mt-1 font-mono">{fieldErrors.email}</p>
          )}
        </div>

        <div>
          <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
            Contact Phone Number *
          </label>
          <input
            type="tel"
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            placeholder="+91 98765 43210"
            className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
          />
          {fieldErrors.phone && (
            <p className="text-xs text-[#FF9FC7] mt-1 font-mono">{fieldErrors.phone}</p>
          )}
        </div>
      </div>

      {/* Traveller Count Selector */}
      <div>
        <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-2">
          Number of Travellers *
        </label>
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={lockTravellerCount || value.travellerCount <= 1}
            onClick={() => handleCountChange(value.travellerCount - 1)}
            className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-[#FFFDFE] font-bold disabled:opacity-40"
            aria-label="Decrease travellers"
          >
            −
          </button>
          <span className="min-w-[3.5rem] text-center font-display font-bold text-xl text-[#FFD1E3]">
            {value.travellerCount}
          </span>
          <button
            type="button"
            disabled={lockTravellerCount || value.travellerCount >= maxTravellers}
            onClick={() => handleCountChange(value.travellerCount + 1)}
            className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/20 text-[#FFFDFE] font-bold disabled:opacity-40"
            aria-label="Increase travellers"
          >
            +
          </button>
          <span className="text-xs font-mono text-[#E8CBD8]/75">
            Max {maxTravellers} for this booking
          </span>
        </div>
        {fieldErrors.travellerCount && (
          <p className="text-xs text-[#FF9FC7] mt-1 font-mono">{fieldErrors.travellerCount}</p>
        )}
      </div>

      {/* Additional Travellers */}
      {value.travellerCount > 1 && (
        <div className="space-y-3 pt-2 border-t border-white/10">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[#FFD1E3] block">
            Additional Traveller Names ({value.travellerCount - 1} required)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Array.from({ length: value.travellerCount - 1 }).map((_, idx) => {
              const errKey = `additional_${idx}`;
              return (
                <div key={idx}>
                  <label className="block text-[10px] font-mono uppercase text-[#E8CBD8]/80 mb-1">
                    Traveller #{idx + 2} Full Name *
                  </label>
                  <input
                    type="text"
                    value={value.additionalTravellers[idx] || ""}
                    onChange={(e) => {
                      const next = [...value.additionalTravellers];
                      next[idx] = e.target.value;
                      onChange({ ...value, additionalTravellers: next });
                    }}
                    placeholder={`Full name of guest ${idx + 2}`}
                    className="w-full rounded-xl bg-black/50 border border-white/20 px-3.5 py-2.5 text-sm text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
                  />
                  {fieldErrors[errKey] && (
                    <p className="text-xs text-[#FF9FC7] mt-1 font-mono">
                      {fieldErrors[errKey]}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Special Booking Notes */}
      <div>
        <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
          Special Booking Notes (Optional)
        </label>
        <textarea
          rows={3}
          value={value.bookingNotes}
          onChange={(e) => onChange({ ...value, bookingNotes: e.target.value })}
          placeholder="Dietary preferences, early check-in request, pickup landmark, or accessibility requirements..."
          className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] placeholder-zinc-500 focus:outline-none focus:border-[#FF9FC7]"
        />
      </div>

      <p className="text-[11px] font-mono text-[#E8CBD8]/70 leading-relaxed">
        Notice: Only essential contact information is collected for booking coordination. Guest reservations are stored under an encrypted browser session token until Google Sign-In linking is enabled.
      </p>
    </div>
  );
}
