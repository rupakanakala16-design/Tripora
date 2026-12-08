"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PublicCustomerUser } from "@/lib/customer-auth";

interface CustomerAccountMenuProps {
  compact?: boolean;
  onAction?: () => void;
}

export default function CustomerAccountMenu({
  compact = false,
  onAction,
}: CustomerAccountMenuProps) {
  const router = useRouter();
  const [user, setUser] = useState<PublicCustomerUser | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    const loadSession = async () => {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (active && json?.authenticated && json.user) {
          setUser(json.user as PublicCustomerUser);
        }
      } catch {
        // Ignore transient network errors
      } finally {
        if (active) setLoaded(true);
      }
    };
    void loadSession();
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Redirect even if network call fails
    } finally {
      if (onAction) onAction();
      router.push("/login");
      router.refresh();
    }
  };

  if (!loaded) {
    return null;
  }

  if (!user) {
    return (
      <Link
        href="/login"
        onClick={onAction}
        className="px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-[#FF9FC7]/20 hover:bg-[#FF9FC7]/30 border border-[#FF9FC7]/50 text-[#FFFDFE] transition-colors"
      >
        Sign In
      </Link>
    );
  }

  const firstName = user.fullName.split(" ")[0] || user.email.split("@")[0] || "Account";

  if (compact) {
    return (
      <div className="flex items-center gap-2">
        <Link
          href="/profile"
          onClick={onAction}
          data-testid="header-profile-link"
          className="px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[#FFD1E3] transition-colors"
        >
          {firstName}
        </Link>
        <button
          type="button"
          data-testid="header-logout-btn"
          disabled={loggingOut}
          onClick={handleLogout}
          className="px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-rose-500/15 hover:bg-rose-500/25 border border-rose-300/35 text-rose-100 transition-colors cursor-pointer"
        >
          {loggingOut ? "..." : "Logout"}
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Link
        href="/profile"
        onClick={onAction}
        data-testid="header-profile-link"
        className="px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[#FFD1E3] transition-colors"
      >
        {firstName}
      </Link>
      <button
        type="button"
        data-testid="header-logout-btn"
        disabled={loggingOut}
        onClick={handleLogout}
        className="px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-rose-500/15 hover:bg-rose-500/25 border border-rose-300/35 text-rose-100 transition-colors cursor-pointer"
      >
        {loggingOut ? "Signing Out..." : "Logout"}
      </button>
    </div>
  );
}
