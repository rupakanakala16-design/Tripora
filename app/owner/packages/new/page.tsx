"use client";

import React, { useEffect, useState } from "react";
import type { DestinationRecord } from "@/lib/types";
import OwnerPortalShell from "../../../components/OwnerPortalShell";
import PackageEditorForm from "../../../components/PackageEditorForm";

function NewPackageContent({ onUnauthorized }: { onUnauthorized: () => void }) {
  const [destinations, setDestinations] = useState<DestinationRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const res = await fetch("/api/owner/destinations", { cache: "no-store" });
        if (res.status === 401) {
          if (active) onUnauthorized();
          return;
        }
        const json = await res.json();
        if (active) {
          setDestinations(Array.isArray(json.destinations) ? json.destinations : []);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [onUnauthorized]);

  if (loading) {
    return (
      <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
        Loading destinations...
      </div>
    );
  }

  return (
    <PackageEditorForm
      mode="create"
      destinations={destinations}
      onUnauthorized={onUnauthorized}
    />
  );
}

export default function OwnerCreatePackagePage() {
  return (
    <OwnerPortalShell title="CREATE PACKAGE" activeNav="packages">
      {({ onUnauthorized }) => <NewPackageContent onUnauthorized={onUnauthorized} />}
    </OwnerPortalShell>
  );
}
