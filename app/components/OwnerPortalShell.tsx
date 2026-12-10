"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface OwnerUserInfo {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  role: "owner" | "admin";
}

interface OwnerPortalShellProps {
  title: string;
  activeNav: "overview" | "bookings" | "destinations" | "packages" | "custom-trips";
  children: (ctx: { onUnauthorized: () => void; ownerUser: OwnerUserInfo | null }) => React.ReactNode;
}

export default function OwnerPortalShell({
  title,
  activeNav,
  children,
}: OwnerPortalShellProps) {
  const router = useRouter();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [ownerUser, setOwnerUser] = useState<OwnerUserInfo | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const redirectToOwnerLogin = useCallback(() => {
    setAuthenticated(false);
    setOwnerUser(null);
    router.replace("/owner/login");
  }, [router]);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await fetch("/api/owner/session", { cache: "no-store" });
        const json = await res.json();
        if (!active) return;
        if (json.authenticated) {
          setAuthenticated(true);
          setOwnerUser((json.user as OwnerUserInfo) || null);
        } else {
          setAuthenticated(false);
          setOwnerUser(null);
          router.replace("/owner/login");
        }
      } catch {
        if (active) {
          setAuthenticated(false);
          setOwnerUser(null);
        }
      } finally {
        if (active) setCheckingAuth(false);
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, [router]);

  const handleLogout = async () => {
    try {
      await fetch("/api/owner/session", { method: "DELETE" });
    } catch {
      // Redirect even if network call fails
    }
    redirectToOwnerLogin();
    router.refresh();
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
                {ownerUser && (
                  <span
                    className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-mono bg-white/[0.04] border border-white/15 text-[#FFD1E3]"
                    title={ownerUser.email}
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span className="max-w-[140px] truncate">{ownerUser.email}</span>
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="px-3.5 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-[#FF6FAE]/15 hover:bg-[#FF6FAE]/25 border border-[#FF6FAE]/40 text-[#FFD1E3] cursor-pointer"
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
            {ownerUser && (
              <div className="px-3 py-2 text-[11px] font-mono text-[#FFD1E3] border-b border-white/10">
                Signed in as {ownerUser.email}
              </div>
            )}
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
              className="mt-1 px-3 py-2 rounded-xl text-xs font-mono uppercase tracking-wider bg-[#FF6FAE]/20 text-[#FFD1E3] text-left cursor-pointer"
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
          <section className="max-w-md mx-auto bento-card-glass p-7 sm:p-9 space-y-5 mt-8 text-center">
            <div className="editorial-badge mx-auto">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE]" />
              <span>PROTECTED OWNER MANAGEMENT</span>
            </div>
            <h1 className="font-display font-bold text-2xl text-[#FFFDFE]">
              Owner Authentication Required
            </h1>
            <p className="text-xs text-[#E8CBD8]/80 leading-relaxed">
              Redirecting to the Owner Portal Google Sign-In page...
            </p>
            <Link href="/owner/login" className="btn-tripora-cta w-full justify-center !py-3 !text-xs">
              Go to Owner Sign In →
            </Link>
          </section>
        ) : (
          children({ onUnauthorized: redirectToOwnerLogin, ownerUser })
        )}
      </div>
    </main>
  );
}
