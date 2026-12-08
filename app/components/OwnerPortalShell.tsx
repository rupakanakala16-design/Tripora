"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

interface OwnerPortalShellProps {
  title: string;
  activeNav: "overview" | "bookings" | "destinations" | "packages" | "custom-trips";
  children: (ctx: { onUnauthorized: () => void }) => React.ReactNode;
}

export default function OwnerPortalShell({
  title,
  activeNav,
  children,
}: OwnerPortalShellProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch("/api/owner/session", { cache: "no-store" });
        const json = await res.json();
        if (active) {
          setAuthenticated(Boolean(json.authenticated));
        }
      } catch {
        if (active) setAuthenticated(false);
      } finally {
        if (active) setCheckingAuth(false);
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/owner/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || "Invalid passcode.");
        return;
      }
      setPasscode("");
      setAuthenticated(true);
    } catch {
      setAuthError("Unable to reach authentication server.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/owner/session", { method: "DELETE" });
    setAuthenticated(false);
  };

  const navLinks = [
    { key: "overview", label: "Dashboard", href: "/owner" },
    { key: "bookings", label: "Bookings", href: "/owner/bookings" },
    { key: "destinations", label: "Destinations", href: "/owner/destinations" },
    { key: "packages", label: "Packages", href: "/owner/packages" },
    { key: "custom-trips", label: "Custom Quotes", href: "/owner/custom-trips" },
  ] as const;

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      {/* Subtle Tripora Dark Plum & Pink Atmospheric Glows */}
      <div className="fixed top-0 right-1/4 w-[650px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.08)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="fixed bottom-0 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />

      {/* Owner Header */}
      <header className="relative z-20 w-full max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 pt-7 pb-6 border-b border-white/10">
        <nav className="flex items-center justify-between gap-4">
          <Link href="/owner" className="min-h-[36px] flex items-center gap-3 group py-1">
            <span className="font-display font-black text-xl sm:text-2xl tracking-[0.14em] uppercase text-[#FFFDFE]">
              TRIPORA
            </span>
            <span className="hidden sm:inline-block text-[10px] font-mono text-[#FF9FC7] tracking-widest uppercase pl-2 border-l border-white/20">
              OWNER PORTAL • {title}
            </span>
          </Link>

          {authenticated && (
            <>
              <div className="hidden md:flex items-center gap-2.5">
                {navLinks.map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    className={`px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider border transition-all ${
                      activeNav === item.key
                        ? "bg-[#FF9FC7]/20 border-[#FF9FC7] text-[#FFFDFE] font-semibold shadow-[0_0_15px_rgba(255,159,199,0.2)]"
                        : "bg-white/[0.04] hover:bg-white/[0.1] border-white/10 text-[#E8CBD8] hover:text-white"
                    }`}
                  >
                    {item.label}
                  </Link>
                ))}
                <Link
                  href="/packages"
                  className="px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[#E8CBD8]"
                >
                  Customer Site ↗
                </Link>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-[#FF6FAE]/15 hover:bg-[#FF6FAE]/25 border border-[#FF6FAE]/40 text-[#FFD1E3]"
                >
                  Sign Out
                </button>
              </div>

              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="md:hidden p-2 rounded-lg bg-white/10 border border-white/15 text-[#FFF5FA]"
                aria-label="Toggle owner navigation"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
              </button>
            </>
          )}
        </nav>

        {authenticated && mobileMenuOpen && (
          <div className="md:hidden mt-4 p-4 rounded-2xl bg-[#23121e]/95 backdrop-blur-2xl border border-[#FFD1E3]/25 flex flex-col gap-2">
            {navLinks.map((item) => (
              <Link
                key={item.key}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={`px-3 py-2 rounded-xl text-xs font-mono uppercase tracking-wider ${
                  activeNav === item.key
                    ? "bg-[#FF9FC7]/20 text-[#FFFDFE] border border-[#FF9FC7]/50"
                    : "text-[#E8CBD8] hover:bg-white/5"
                }`}
              >
                {item.label}
              </Link>
            ))}
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="mt-1 px-3 py-2 rounded-xl text-xs font-mono uppercase tracking-wider bg-[#FF6FAE]/20 text-[#FFD1E3] text-left"
            >
              Sign Out
            </button>
          </div>
        )}
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 py-10">
        {checkingAuth ? (
          <div className="bento-card-glass p-12 text-center text-xs font-mono text-[#E8CBD8]">
            Verifying Owner Session...
          </div>
        ) : !authenticated ? (
          <section className="max-w-md mx-auto bento-card-glass p-7 sm:p-9 space-y-5 mt-8">
            <div>
              <div className="editorial-badge mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
                <span>PROTECTED OWNER MANAGEMENT</span>
              </div>
              <h1 className="font-display font-bold text-2xl text-[#FFFDFE]">
                Sign In to Owner Portal
              </h1>
              <p className="text-xs text-[#E8CBD8]/80 mt-2 leading-relaxed">
                Manage reservations, verify bookings, inspect custom trip requests, and record internal notes. Enter the server-configured owner passcode.
              </p>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-[11px] font-mono uppercase tracking-wider text-[#E8CBD8] mb-1.5">
                  Owner Access Passcode
                </label>
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter owner passcode"
                  autoComplete="current-password"
                  className="w-full rounded-2xl bg-black/50 border border-white/20 px-4 py-3 text-sm text-[#FFFDFE] focus:outline-none focus:border-[#FF9FC7]"
                />
              </div>

              {authError && (
                <p className="text-xs font-mono text-[#FF9FC7]" role="alert">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting || !passcode.trim()}
                className="btn-tripora-cta w-full justify-center !py-3 !text-xs disabled:opacity-50"
                id="btn-owner-signin"
              >
                {submitting ? "Verifying..." : "Unlock Owner Dashboard →"}
              </button>
            </form>

            <p className="text-[11px] font-mono text-[#E8CBD8]/65 leading-relaxed pt-2 border-t border-white/10">
              Configured via <span className="text-[#FFD1E3]">OWNER_DASHBOARD_PASSCODE</span> server environment variable until Google OAuth owner role enforcement is enabled.
            </p>
          </section>
        ) : (
          children({ onUnauthorized: () => setAuthenticated(false) })
        )}
      </div>
    </main>
  );
}
