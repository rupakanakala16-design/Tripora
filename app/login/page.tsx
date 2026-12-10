"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import TriporaAuthShell, { GoogleOAuthButton } from "@/app/components/TriporaAuthShell";
import { sanitizeInternalRedirect } from "@/lib/auth-edge";

type AuthMode = "login" | "signup" | "forgot";

const INPUT_CLASS =
  "w-full rounded-2xl bg-[#FFFFFF] border border-[#DCE3E6] hover:border-[#16B8B0]/60 focus:border-[#16B8B0] focus:ring-4 focus:ring-[#16B8B0]/18 pl-11 pr-4 py-3 text-sm text-[#263238] placeholder:text-[#8E9BA1] outline-none transition-all duration-200";

const COMPACT_INPUT_CLASS =
  "w-full rounded-2xl bg-[#FFFFFF] border border-[#DCE3E6] hover:border-[#16B8B0]/60 focus:border-[#16B8B0] focus:ring-4 focus:ring-[#16B8B0]/18 pl-11 pr-4 py-2.5 text-sm text-[#263238] placeholder:text-[#8E9BA1] outline-none transition-all duration-200";

const LABEL_CLASS = "block text-xs font-medium text-[#263238]";

const PRIMARY_GRADIENT_CTA_CLASS =
  "w-full rounded-2xl py-3.5 px-6 font-semibold text-sm tracking-wide text-[#FFFFFF] bg-[linear-gradient(90deg,#F28CA8_0%,#16B8B0_100%)] hover:brightness-[1.04] hover:shadow-[0_14px_30px_rgba(22,184,176,0.34),0_6px_18px_rgba(242,140,168,0.32)] active:scale-[0.99] transition-all duration-200 shadow-[0_10px_24px_rgba(242,140,168,0.32)] disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer";

function MailIcon() {
  return (
    <svg
      className="w-4 h-4 text-[#087F83]/75 pointer-events-none"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg
      className="w-4 h-4 text-[#087F83]/75 pointer-events-none"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
      />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      className="w-4 h-4 text-[#087F83]/75 pointer-events-none"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
      />
    </svg>
  );
}

function PhoneIcon() {
  return (
    <svg
      className="w-4 h-4 text-[#087F83]/75 pointer-events-none"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.8}
      aria-hidden="true"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z"
      />
    </svg>
  );
}

function LoginContent() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const rawRedirect = searchParams.get("redirect");
  const redirectTarget = sanitizeInternalRedirect(rawRedirect, "/");
  const initialModeParam = searchParams.get("mode") === "signup" ? "signup" : "login";
  const urlError = searchParams.get("error");
  const urlErrorDesc = searchParams.get("error_description");

  const [mode, setMode] = useState<AuthMode>(initialModeParam);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(() =>
    urlErrorDesc
      ? urlErrorDesc
      : urlError
        ? "Unable to complete authentication. Please try again."
        : null
  );
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [googleConfigured, setGoogleConfigured] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    const checkSession = async () => {
      try {
        const res = await fetch("/api/auth/session", { cache: "no-store" });
        const json = await res.json().catch(() => null);
        if (!active || !json) return;
        setGoogleConfigured(Boolean(json.googleOAuthEnabled));
        if (json.authenticated) {
          router.replace(redirectTarget);
        }
      } catch {
        // Ignore transient network errors
      }
    };
    void checkSession();
    return () => {
      active = false;
    };
  }, [redirectTarget, router]);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setStatusMsg(null);
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setErrorMsg("Please enter your password.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          rememberMe,
          redirect: redirectTarget,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || "Invalid email or password.");
        return;
      }

      const destination = sanitizeInternalRedirect(json.redirectTo || redirectTarget, "/");
      router.push(destination);
      router.refresh();
    } catch {
      setErrorMsg("Network error while signing in. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg("Please enter your full name (at least 2 characters).");
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setErrorMsg("Password must be at least 8 characters and include letters & numbers.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          password,
          rememberMe,
          redirect: redirectTarget,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || "Unable to create your account.");
        return;
      }

      if (json.requiresEmailVerification) {
        setStatusMsg(
          json.message ||
            "Account created! Check your inbox to verify your email before signing in."
        );
        setMode("login");
        setPassword("");
        return;
      }

      const destination = sanitizeInternalRedirect(json.redirectTo || redirectTarget, "/");
      router.push(destination);
      router.refresh();
    } catch {
      setErrorMsg("Network error while creating your account.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg("Please enter the email address associated with your account.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(json.error || "Unable to send password reset email.");
        return;
      }
      setStatusMsg(
        json.message || "Check your email inbox for password reset instructions."
      );
    } catch {
      setErrorMsg("Network error sending reset request.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleContinue = () => {
    setErrorMsg(null);
    setStatusMsg(null);
    if (googleConfigured === false) {
      setErrorMsg(
        "Google Sign-In is awaiting Supabase Auth & Google OAuth configuration in .env.local."
      );
      return;
    }
    setGoogleLoading(true);
    const params = new URLSearchParams();
    if (redirectTarget !== "/") {
      params.set("redirect", redirectTarget);
    }
    params.set("remember", rememberMe ? "1" : "0");
    window.location.href = `/api/auth/oauth/google?${params.toString()}`;
  };

  return (
    <section
      data-testid="login-glass-card"
      className="animate-login-card-enter w-full max-w-[446px] rounded-[28px] bg-[#FFFFFF]/[0.94] backdrop-blur-md border border-[#16B8B0]/35 shadow-[0_26px_75px_rgba(8,52,64,0.28),0_0_0_1px_rgba(255,208,217,0.35)] px-6 py-7 sm:px-9 sm:py-9 text-[#263238]"
    >
            {/* Subtle top tropical accent strip */}
            <div
              aria-hidden="true"
              className="h-1 w-16 rounded-full bg-[linear-gradient(90deg,#F28CA8_0%,#FFB38A_50%,#16B8B0_100%)] mb-4"
            />

            {/* Customer Portal Badge */}
            <div className="inline-flex items-center gap-2 rounded-full bg-[#16B8B0]/10 border border-[#16B8B0]/35 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#05676B] mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F28CA8]" />
              <span>Customer Portal</span>
            </div>

            {/* Card Header */}
            <header className="space-y-2 mb-6">
              <h1 className="font-[family-name:var(--font-playfair)] font-bold text-3xl sm:text-[32px] leading-tight tracking-tight text-[#087F83]">
                {mode === "signup"
                  ? "Create your account"
                  : mode === "forgot"
                    ? "Reset your password"
                    : "Welcome to Tripora"}
              </h1>

              <p className="text-xs sm:text-[13px] leading-relaxed text-[#5F6B72]">
                {mode === "forgot"
                  ? "Enter your registered email address and we will send recovery instructions."
                  : mode === "signup"
                    ? "Join Tripora to unlock curated destinations, custom itineraries, and direct bookings."
                    : "Your journey begins here. Discover beautiful destinations, explore new experiences, and plan unforgettable trips."}
              </p>
            </header>

            {/* Feedback Banners */}
            {errorMsg && (
              <div
                role="alert"
                data-testid="login-error-banner"
                className="mb-4 rounded-2xl bg-[#FFD0D9]/45 border border-[#F28CA8] px-4 py-3 text-xs text-[#59416F] font-medium leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            {statusMsg && (
              <div
                role="status"
                data-testid="login-status-banner"
                className="mb-4 rounded-2xl bg-[#16B8B0]/12 border border-[#16B8B0]/50 px-4 py-3 text-xs text-[#087F83] font-medium leading-relaxed"
              >
                {statusMsg}
              </div>
            )}

            {/* Mode 1: Sign In */}
            {mode === "login" && (
              <div className="space-y-4">
                {/* Google Button */}
                <GoogleOAuthButton
                  loading={googleLoading}
                  disabled={loading}
                  onClick={handleGoogleContinue}
                />

                {/* Divider */}
                <div className="relative flex items-center py-1" aria-hidden="true">
                  <div className="flex-grow border-t border-[#E6ECEE]" />
                  <span className="mx-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[#59646A]">
                    OR CONTINUE WITH EMAIL
                  </span>
                  <div className="flex-grow border-t border-[#E6ECEE]" />
                </div>

                {/* Email & Password Form */}
                <form onSubmit={handleEmailLogin} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <label htmlFor="login-email" className={LABEL_CLASS}>
                      Email Address
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <MailIcon />
                      </span>
                      <input
                        id="login-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email address"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="login-password" className={LABEL_CLASS}>
                        Password
                      </label>
                      <button
                        type="button"
                        data-testid="forgot-password-link"
                        onClick={() => switchMode("forgot")}
                        className="min-h-[24px] inline-flex items-center text-xs font-medium text-[#AD3259] hover:text-[#05676B] transition-colors cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <LockIcon />
                      </span>
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={`${INPUT_CLASS} pr-[72px]`}
                      />
                      <button
                        type="button"
                        data-testid="toggle-password-visibility"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 min-h-[28px] min-w-[48px] px-3 py-1 inline-flex items-center justify-center rounded-lg bg-[#F0F7F7] hover:bg-[#FFD0D9]/60 text-[10px] font-semibold uppercase tracking-wider text-[#05676B] transition-colors cursor-pointer"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs pt-0.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[#5A676E]">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 rounded border-[#CBD5D9] accent-[#16B8B0] cursor-pointer"
                      />
                      <span>Remember me</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    data-testid="login-submit-btn"
                    disabled={loading || googleLoading}
                    className={PRIMARY_GRADIENT_CTA_CLASS}
                  >
                    {loading ? "Signing in to Tripora..." : "Sign In"}
                  </button>
                </form>

                {/* Create Account Link */}
                <div className="pt-2 text-center text-xs text-[#525E65]">
                  <span>Don&apos;t have an account? </span>
                  <button
                    type="button"
                    data-testid="switch-to-signup-btn"
                    onClick={() => switchMode("signup")}
                    className="min-h-[24px] inline-flex items-center font-semibold text-[#05676B] hover:text-[#AD3259] transition-colors cursor-pointer"
                  >
                    Create Account
                  </button>
                </div>

                {/* Separate Owner Entry Point */}
                <div className="pt-3 border-t border-[#E6ECEE] flex items-center justify-between text-[11px] text-[#5F6B72]">
                  <span>Tripora Management?</span>
                  <Link
                    href="/owner/login"
                    className="min-h-[24px] inline-flex items-center font-semibold text-[#05676B] hover:text-[#AD3259] transition-colors"
                  >
                    Owner Sign In →
                  </Link>
                </div>
              </div>
            )}

            {/* Mode 2: Create Account */}
            {mode === "signup" && (
              <div className="space-y-4">
                <form onSubmit={handleSignup} className="space-y-3.5" noValidate>
                  <div className="space-y-1">
                    <label htmlFor="signup-name" className={LABEL_CLASS}>
                      Full Name
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <UserIcon />
                      </span>
                      <input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Enter your full name"
                        className={COMPACT_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-email" className={LABEL_CLASS}>
                      Email Address
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <MailIcon />
                      </span>
                      <input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email address"
                        className={COMPACT_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-phone" className={LABEL_CLASS}>
                      Phone (Optional)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <PhoneIcon />
                      </span>
                      <input
                        id="signup-phone"
                        type="tel"
                        autoComplete="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98220 01122"
                        className={COMPACT_INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="signup-password" className={LABEL_CLASS}>
                      Password
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <LockIcon />
                      </span>
                      <input
                        id="signup-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="8+ chars (letters & numbers)"
                        className={`${COMPACT_INPUT_CLASS} pr-[72px]`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 min-h-[28px] min-w-[48px] px-3 py-1 inline-flex items-center justify-center rounded-lg bg-[#F0F7F7] hover:bg-[#FFD0D9]/60 text-[10px] font-semibold uppercase tracking-wider text-[#05676B] transition-colors cursor-pointer"
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    data-testid="signup-submit-btn"
                    disabled={loading}
                    className={`${PRIMARY_GRADIENT_CTA_CLASS} mt-1`}
                  >
                    {loading ? "Creating Account..." : "Create Account"}
                  </button>
                </form>

                <div className="pt-2 text-center text-xs text-[#525E65]">
                  <span>Already have an account? </span>
                  <button
                    type="button"
                    data-testid="switch-to-login-btn"
                    onClick={() => switchMode("login")}
                    className="min-h-[24px] inline-flex items-center font-semibold text-[#05676B] hover:text-[#AD3259] transition-colors cursor-pointer"
                  >
                    Sign In
                  </button>
                </div>
              </div>
            )}

            {/* Mode 3: Forgot Password */}
            {mode === "forgot" && (
              <div className="space-y-4">
                <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
                  <div className="space-y-1.5">
                    <label htmlFor="forgot-email" className={LABEL_CLASS}>
                      Email Address
                    </label>
                    <div className="relative">
                      <span className="absolute left-3.5 top-1/2 -translate-y-1/2">
                        <MailIcon />
                      </span>
                      <input
                        id="forgot-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email address"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    data-testid="forgot-submit-btn"
                    disabled={loading}
                    className={PRIMARY_GRADIENT_CTA_CLASS}
                  >
                    {loading ? "Sending Reset Link..." : "Send Reset Link"}
                  </button>
                </form>

                <div className="pt-2 text-center text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode("login")}
                    className="min-h-[24px] inline-flex items-center font-semibold text-[#05676B] hover:text-[#AD3259] transition-colors cursor-pointer"
                  >
                    ← Back to Sign In
                  </button>
                </div>
              </div>
            )}
          </section>
  );
}

export default function LoginPage() {
  return (
    <TriporaAuthShell loadingLabel="Loading Tripora login...">
      <LoginContent />
    </TriporaAuthShell>
  );
}
