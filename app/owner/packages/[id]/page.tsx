"use client";

import React, { use, useEffect, useState } from "react";
import Link from "next/link";
import type { TravelPackage } from "@/lib/booking-types";
import type { DestinationRecord } from "@/lib/types";
import OwnerPortalShell from "../../../components/OwnerPortalShell";
import PackageEditorForm from "../../../components/PackageEditorForm";

function EditPackageContent({
  id,
  onUnauthorized,
}: {
  id: string;
  onUnauthorized: () => void;
}) {
  const [pkg, setPkg] = useState<TravelPackage | null>(null);
  const [destinations, setDestinations] = useState<DestinationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const [pkgRes, destRes] = await Promise.all([
          fetch(`/api/owner/packages/${encodeURIComponent(id)}`, { cache: "no-store" }),
          fetch("/api/owner/destinations", { cache: "no-store" }),
        ]);
        if (pkgRes.status === 401 || destRes.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const [pkgJson, destJson] = await Promise.all([pkgRes.json(), destRes.json()]);
        if (!pkgRes.ok || !pkgJson.pkg) {
          throw new Error(pkgJson.error || "Travel package not found.");
        }
        if (active) {
          setPkg(pkgJson.pkg as TravelPackage);
          setDestinations(Array.isArray(destJson.destinations) ? destJson.destinations : []);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Unable to load package.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [id, onUnauthorized]);

  if (loading) {
    return (
      <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
        Loading travel package editor...
      </div>
    );
  }

  if (error || !pkg) {
    return (
      <div className="bento-card-glass p-8 text-center space-y-4">
        <p className="text-base text-[#FFD1E3]">{error || "Package not found."}</p>
        <Link href="/owner/packages" className="btn-tripora-cta inline-flex !py-2.5 !px-5 !text-xs">
          ← Back to Packages
        </Link>
      </div>
    );
  }

  return (
    <PackageEditorForm
      mode="edit"
      initialPackage={pkg}
      destinations={destinations}
      onUnauthorized={onUnauthorized}
    />
  );
}

export default function OwnerEditPackagePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  return (
    <OwnerPortalShell title="EDIT PACKAGE" activeNav="packages">
      {({ onUnauthorized }) => <EditPackageContent id={id} onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
