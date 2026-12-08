"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  formatINR,
  type PackagePublishStatus,
  type TravelPackage,
} from "@/lib/booking-types";
import OwnerPortalShell from "../../components/OwnerPortalShell";

function OwnerPackagesListContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | PackagePublishStatus>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadPackages = async () => {
    try {
      const res = await fetch("/api/owner/packages", { cache: "no-store" });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to load packages");
      setPackages(Array.isArray(json.packages) ? json.packages : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load travel packages.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const res = await fetch("/api/owner/packages", { cache: "no-store" });
        if (res.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load packages");
        if (active) setPackages(Array.isArray(json.packages) ? json.packages : []);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Failed to load travel packages.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  const changePublishStatus = async (pkg: TravelPackage, nextStatus: PackagePublishStatus) => {
    setError(null);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/owner/packages/${encodeURIComponent(pkg.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publish_status: nextStatus }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Could not update package publish status.");
        return;
      }
      setStatusMsg(`Package "${pkg.title}" moved to ${nextStatus.toUpperCase()}.`);
      await loadPackages();
    } catch {
      setError("Network error updating publish status.");
    }
  };

  const filtered =
    statusFilter === "all"
      ? packages
      : packages.filter((p) => p.publish_status === statusFilter);

  return (
    <div className="space-y-8">
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7] block">
            PACKAGE ARCHITECT &amp; PUBLISHING
          </span>
          <h1 className="font-display font-extrabold text-3xl text-[#FFFDFE] mt-1">
            Travel Package Management ({packages.length})
          </h1>
          <p className="text-xs text-[#E8CBD8]/80 mt-1">
            Only packages marked Published appear on the public Tripora website and booking flow.
          </p>
        </div>

        <Link
          href="/owner/packages/new"
          id="btn-new-package"
          className="btn-tripora-cta !py-2.5 !px-5 !text-xs self-start sm:self-auto"
        >
          + Create Package
        </Link>
      </section>

      {/* Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(["all", "published", "draft", "unpublished", "archived"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-mono uppercase tracking-wider border transition-all ${
              statusFilter === st
                ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE] font-semibold"
                : "bg-white/[0.04] border-white/10 text-[#E8CBD8] hover:text-white"
            }`}
          >
            {st}
          </button>
        ))}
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
          Loading packages...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filtered.map((pkg) => {
            const availDates = pkg.departures.filter((d) => d.is_available).length;
            return (
              <article
                key={pkg.id}
                className="bento-card-glass p-6 flex flex-col justify-between gap-5"
                data-testid={`owner-package-${pkg.slug}`}
              >
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="relative w-full sm:w-32 h-36 sm:h-28 rounded-2xl overflow-hidden border border-white/15 flex-shrink-0 bg-black/40">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={pkg.image_url}
                      alt={pkg.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                        {pkg.destination_name} • {pkg.duration_days}D/{pkg.duration_nights}N
                      </span>
                      <span
                        className={`text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full border ${
                          pkg.publish_status === "published"
                            ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFD1E3]"
                            : "bg-white/[0.06] border-white/15 text-[#E8CBD8]"
                        }`}
                        data-testid={`owner-pkg-status-${pkg.slug}`}
                      >
                        {pkg.publish_status}
                      </span>
                    </div>
                    <h2 className="font-display font-bold text-xl text-[#FFFDFE] truncate">
                      {pkg.title}
                    </h2>
                    <p className="text-xs text-[#E8CBD8]/75 line-clamp-2">{pkg.summary}</p>
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono">
                      <span className="text-[#FFD1E3] font-bold">
                        {formatINR(pkg.price_per_person)} / person
                      </span>
                      <span className="text-[#E8CBD8]/70">
                        {pkg.itinerary.length} day(s) • {availDates} open date(s)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {pkg.publish_status !== "published" ? (
                      <button
                        type="button"
                        onClick={() => void changePublishStatus(pkg, "published")}
                        className="px-3 py-1 rounded-full bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/35 border border-[#FF9FC7]/50 text-[10px] font-mono uppercase text-[#FFFDFE]"
                      >
                        Publish
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void changePublishStatus(pkg, "unpublished")}
                        className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[10px] font-mono uppercase text-[#FFD1E3]"
                      >
                        Unpublish
                      </button>
                    )}
                    {pkg.publish_status !== "archived" && (
                      <button
                        type="button"
                        onClick={() => void changePublishStatus(pkg, "archived")}
                        className="px-3 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[10px] font-mono uppercase text-[#E8CBD8]/75"
                      >
                        Archive
                      </button>
                    )}
                    <Link
                      href={`/packages/${encodeURIComponent(pkg.slug)}?preview=1`}
                      target="_blank"
                      className="px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[10px] font-mono uppercase text-[#E8CBD8]"
                    >
                      Preview ↗
                    </Link>
                  </div>

                  <Link
                    href={`/owner/packages/${encodeURIComponent(pkg.id)}`}
                    className="btn-tripora-cta !py-1.5 !px-4 !text-[11px]"
                  >
                    Edit Package →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function OwnerPackagesPage() {
  return (
    <OwnerPortalShell title="PACKAGE MANAGEMENT" activeNav="packages">
      {({ onUnauthorized }) => <OwnerPackagesListContent onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
