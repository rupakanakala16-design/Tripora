"use client";

import React from "react";
import Image from "next/image";
import { resolveItineraryDayImage } from "@/lib/destinations";
import { getDayActivities } from "@/lib/itinerary";
import type { ItineraryDay } from "@/lib/types";

interface ItineraryDayCardProps {
  destinationId: string;
  destinationName: string;
  day: ItineraryDay;
  compact?: boolean;
}

export default function ItineraryDayCard({
  destinationId,
  destinationName,
  day,
  compact = false,
}: ItineraryDayCardProps) {
  const dayNumberLabel = `DAY ${String(day.day).padStart(2, "0")}`;
  const timeLabel = day.timeLabel || day.timeOfDay;
  const imageSrc = resolveItineraryDayImage(destinationId, day.day, day.image);
  const imageAlt =
    day.imageAlt || `${destinationName} — ${day.title}`;
  const activities = getDayActivities(day);

  return (
    <div
      className={`${
        compact ? "p-3" : "p-3.5 sm:p-4"
      } rounded-2xl bg-white/[0.04] border border-white/10 transition-colors hover:border-[#FF9FC7]/30`}
    >
      <div className="flex flex-col sm:flex-row gap-3.5 items-start">
        {/* Compact Day Photograph */}
        <div
          className={`relative w-full ${
            compact ? "h-28 sm:w-20 sm:h-20" : "h-32 sm:w-24 sm:h-24"
          } rounded-xl overflow-hidden border border-white/15 flex-shrink-0 bg-black/30`}
        >
          <Image
            src={imageSrc}
            alt={imageAlt}
            fill
            unoptimized={imageSrc.startsWith("/api/media/") || imageSrc.startsWith("http")}
            sizes="(max-width: 640px) 100vw, 96px"
            loading="lazy"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/60 via-transparent to-transparent pointer-events-none" />
          <span className="absolute bottom-1.5 left-1.5 text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-black/65 text-[#FFD1E3] border border-white/10">
            {dayNumberLabel}
          </span>
        </div>

        {/* Structured Day Content */}
        <div className="flex-1 min-w-0 w-full space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h5 className="font-display font-bold text-xs sm:text-sm text-[#FFD1E3] leading-snug">
              <span className="text-[#FF9FC7] mr-1.5">{dayNumberLabel} –</span>
              {day.title}
            </h5>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#FF9FC7]/12 border border-[#FF9FC7]/30 text-[#FF9FC7] whitespace-nowrap">
              {timeLabel}
            </span>
          </div>

          {/* Bullet-Point Activities */}
          {activities.length > 0 && (
            <ul className="space-y-1 text-xs text-[#FFFDFE]/90 leading-relaxed">
              {activities.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#FF6FAE] flex-shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Separate Photo Tip */}
          {day.photoTip && (
            <div className="pt-2 border-t border-white/10 flex items-start gap-2 text-[11px] font-mono">
              <span className="text-[#FF9FC7] uppercase tracking-wider font-semibold flex-shrink-0">
                Photo Tip:
              </span>
              <span className="text-[#E8CBD8]/90 leading-relaxed">{day.photoTip}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
