"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CustomerAccountMenu from "./CustomerAccountMenu";
import ItineraryDayCard from "./ItineraryDayCard";
import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentStatusLabel,
  type CustomTripRequest,
  type OwnerBookingRecord,
  type OwnerDashboardMetrics,
  type PaymentTransactionRecord,
} from "@/lib/booking-types";

const AgraDestinationExplorer = dynamic(
  () => import("./AgraDestinationExplorer"),
  {
    loading: () => (
      <section
        id="explore"
        aria-hidden="true"
        className="relative w-full min-h-[92vh] lg:h-[100vh] bg-[#0A070D]"
      />
    ),
  }
);
import {
  HERO_FEATURED_IDS,
  INITIAL_DESTINATIONS,
  resolveDestinationImage,
} from "@/lib/destinations";
import type { DestinationRecord, SaveStatus, TripItinerary } from "@/lib/types";
import { useVisitorData } from "@/lib/useVisitorData";

type FeaturedDestination = DestinationRecord;

const FEATURED_DESTINATIONS: FeaturedDestination[] = INITIAL_DESTINATIONS.filter((d) =>
  (HERO_FEATURED_IDS as readonly string[]).includes(d.id)
);

const TOTAL_FRAMES = 78;

const TRIPORA_DESTINATIONS_ROW_1 = [
  { name: "KYOTO", region: "JAPAN", mark: "✦" },
  { name: "PARIS", region: "FRANCE", mark: "•" },
  { name: "SWITZERLAND", region: "ALPS", mark: "✦" },
  { name: "BALI", region: "INDONESIA", mark: "•" },
  { name: "SANTORINI", region: "GREECE", mark: "✦" },
  { name: "TOKYO", region: "JAPAN", mark: "•" },
  { name: "NORWAY", region: "FJORDS", mark: "✦" },
  { name: "NEW YORK", region: "USA", mark: "•" },
];

const TRIPORA_DESTINATIONS_ROW_2 = [
  { name: "MALDIVES", region: "ATOLLS", mark: "✦" },
  { name: "ICELAND", region: "NORDIC", mark: "•" },
  { name: "AMALFI", region: "ITALY", mark: "✦" },
  { name: "DUBAI", region: "EMIRATES", mark: "•" },
  { name: "LONDON", region: "UK", mark: "✦" },
  { name: "DOLOMITES", region: "ITALY", mark: "•" },
  { name: "PATAGONIA", region: "CHILE", mark: "✦" },
  { name: "ARASHIYAMA", region: "KYOTO", mark: "•" },
];

interface OwnerOverviewDestination {
  id: string;
  name: string;
  region: string;
  image_url: string;
  season: string;
  coordinates: string;
  elevation: string;
  highlight: string;
  is_published: boolean;
}

interface OwnerOverviewPayload {
  metrics: OwnerDashboardMetrics;
  recentBookings: OwnerBookingRecord[];
  recentCustomRequests: CustomTripRequest[];
  recentDemoTransactions: PaymentTransactionRecord[];
  destinationsOverview?: OwnerOverviewDestination[];
  source: "supabase" | "local";
  ownerUser?: {
    email: string;
    fullName: string;
    avatarUrl: string | null;
    role: "owner" | "admin";
  } | null;
}

const OWNER_MANAGEMENT_MARQUEE = [
  { name: "ALL BOOKINGS", region: "OPERATIONS", mark: "✦", href: "/owner/bookings" },
  { name: "CUSTOM QUOTES", region: "BESPOKE", mark: "•", href: "/owner/custom-trips" },
  { name: "PACKAGES", region: "CATALOG", mark: "✦", href: "/owner/packages" },
  { name: "NEW PACKAGE", region: "STUDIO", mark: "•", href: "/owner/packages/new" },
  { name: "DESTINATIONS", region: "INVENTORY", mark: "✦", href: "/owner/destinations" },
  { name: "DEMO LEDGER", region: "SIMULATOR", mark: "•", href: "#demo-transactions-section" },
  { name: "REVENUE MIX", region: "ANALYTICS", mark: "✦", href: "#experiences" },
  { name: "AGRA 360°", region: "EXPERIENCE", mark: "•", href: "#explore" },
];

export default function TriporaHomeExperience({
  mode = "customer",
}: {
  mode?: "customer" | "owner";
} = {}) {
  const isOwnerMode = mode === "owner";
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isExplorerOpen, setIsExplorerOpen] = useState(false);
  const [featuredDestinations, setFeaturedDestinations] =
    useState<FeaturedDestination[]>(FEATURED_DESTINATIONS);
  const [activeDestination, setActiveDestination] = useState<FeaturedDestination>(
    FEATURED_DESTINATIONS[0]
  );
  const [searchQuery, setSearchQuery] = useState("");
  const [modalTab, setModalTab] = useState<"discover" | "saved" | "trips">("discover");
  const [modalDestinations, setModalDestinations] =
    useState<DestinationRecord[]>(FEATURED_DESTINATIONS);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isPlanningTrip, setIsPlanningTrip] = useState(false);
  const [tripError, setTripError] = useState<string | null>(null);
  const [generatedItinerary, setGeneratedItinerary] = useState<TripItinerary | null>(null);
  const [tripSaveStatus, setTripSaveStatus] = useState<SaveStatus | null>(null);
  const [expandedTripId, setExpandedTripId] = useState<string | null>(null);

  // Owner Portal State (active only when mode === "owner")
  const [ownerOverview, setOwnerOverview] = useState<OwnerOverviewPayload | null>(null);
  const [ownerLoading, setOwnerLoading] = useState<boolean>(isOwnerMode);
  const [ownerError, setOwnerError] = useState<string | null>(null);
  const [ownerPreviewSlide, setOwnerPreviewSlide] = useState<0 | 1 | 2>(0);

  const { favorites, trips, isFavorite, toggleFavorite, createTrip, deleteTrip, storageMode } =
    useVisitorData({ enabled: !isOwnerMode });

  const fetchOwnerOverview = useCallback(async () => {
    const res = await fetch("/api/owner/overview", { cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      router.replace("/owner/login");
      return null;
    }
    const json = (await res.json().catch(() => null)) as
      | (OwnerOverviewPayload & { error?: string })
      | null;
    if (!res.ok || !json || !json.metrics) {
      throw new Error(json?.error || "Unable to load Owner database overview.");
    }
    return json;
  }, [router]);

  const applyOwnerOverview = useCallback((json: OwnerOverviewPayload) => {
    setOwnerOverview(json);
    if (Array.isArray(json.destinationsOverview) && json.destinationsOverview.length > 0) {
      const first = json.destinationsOverview[0];
      setActiveDestination((prev) => ({
        ...prev,
        id: first.id || prev.id,
        name: first.name || prev.name,
        region: first.region || prev.region,
        image_url: first.image_url || prev.image_url,
        image: first.image_url || prev.image,
        season: first.season || prev.season,
        coordinates: first.coordinates || prev.coordinates,
        elevation: first.elevation || prev.elevation,
        highlight: first.highlight || prev.highlight,
      }));
    }
  }, []);

  const loadOwnerOverview = useCallback(async () => {
    if (!isOwnerMode) return;
    setOwnerLoading(true);
    setOwnerError(null);
    try {
      const json = await fetchOwnerOverview();
      if (json) applyOwnerOverview(json);
    } catch (err) {
      setOwnerError(
        err instanceof Error ? err.message : "Failed to load Owner overview from database."
      );
    } finally {
      setOwnerLoading(false);
    }
  }, [applyOwnerOverview, fetchOwnerOverview, isOwnerMode]);

  useEffect(() => {
    if (!isOwnerMode) return;
    let active = true;
    const syncInitialOverview = async () => {
      try {
        const json = await fetchOwnerOverview();
        if (active && json) {
          applyOwnerOverview(json);
        }
      } catch (err) {
        if (active) {
          setOwnerError(
            err instanceof Error ? err.message : "Failed to load Owner overview from database."
          );
        }
      } finally {
        if (active) setOwnerLoading(false);
      }
    };
    void syncInitialOverview();
    return () => {
      active = false;
    };
  }, [applyOwnerOverview, fetchOwnerOverview, isOwnerMode]);

  const handleOwnerLogout = useCallback(async () => {
    try {
      await fetch("/api/owner/session", { method: "DELETE" });
    } catch {
      // Redirect even if network call fails
    }
    router.replace("/owner/login");
    router.refresh();
  }, [router]);

  const scrollToSection = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
  }, []);

  // Load featured destinations from backend API on mount (Customer mode only)
  useEffect(() => {
    if (isOwnerMode) return;
    let active = true;
    const loadFeatured = async () => {
      try {
        const res = await fetch("/api/destinations");
        if (!res.ok) return;
        const json = await res.json();
        if (!active || !Array.isArray(json.destinations)) return;

        const all = json.destinations as DestinationRecord[];
        const heroOnes = all.filter((d) =>
          (HERO_FEATURED_IDS as readonly string[]).includes(d.id)
        );
        if (heroOnes.length > 0) {
          setFeaturedDestinations(heroOnes);
          setActiveDestination((prev) => heroOnes.find((d) => d.id === prev.id) || heroOnes[0]);
        }
      } catch {
        // Keep initial seed data on transient error
      }
    };
    void loadFeatured();
    return () => {
      active = false;
    };
  }, [isOwnerMode]);

  // Search destinations when Discovery Modal is open or query changes
  const fetchModalDestinations = useCallback(async (query: string) => {
    setSearchLoading(true);
    setSearchError(null);
    try {
      const url = query.trim()
        ? `/api/destinations?q=${encodeURIComponent(query.trim())}`
        : "/api/destinations";
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error("Failed to search destinations");
      }
      const json = await res.json();
      const results = Array.isArray(json.destinations)
        ? (json.destinations as DestinationRecord[])
        : [];
      setModalDestinations(
        query.trim()
          ? results
          : results.filter((d) => (HERO_FEATURED_IDS as readonly string[]).includes(d.id)).length > 0
            ? results
            : FEATURED_DESTINATIONS
      );
    } catch {
      setSearchError("Unable to search destinations right now. Please try again.");
    } finally {
      setSearchLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isExplorerOpen || modalTab !== "discover") return;
    const timer = setTimeout(() => {
      void fetchModalDestinations(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [isExplorerOpen, modalTab, searchQuery, fetchModalDestinations]);

  const handleSelectHeroDestination = useCallback(async (dest: FeaturedDestination) => {
    setActiveDestination(dest);
    try {
      const res = await fetch(`/api/destinations/${encodeURIComponent(dest.id)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.destination) {
          setActiveDestination(json.destination as DestinationRecord);
        }
      }
    } catch {
      // Keep already selected destination
    }
  }, []);

  const handleOpenDiscoveryModal = useCallback(
    (initialQuery?: string) => {
      if (typeof initialQuery === "string") {
        setSearchQuery(initialQuery);
      }
      setModalTab("discover");
      setGeneratedItinerary(null);
      setTripError(null);
      setIsExplorerOpen(true);
    },
    []
  );

  const handleLaunchExperience = useCallback(async () => {
    setIsPlanningTrip(true);
    setTripError(null);
    const result = await createTrip(activeDestination.id, searchQuery);
    setIsPlanningTrip(false);

    if (result.error || !result.itinerary) {
      setTripError(result.error || "Unable to generate itinerary.");
      return;
    }

    setGeneratedItinerary(result.itinerary);
    setTripSaveStatus(result.saveStatus || null);
  }, [activeDestination.id, createTrip, searchQuery]);

  // Close Discovery Modal or mobile menu on Escape key
  useEffect(() => {
    if (!isExplorerOpen && !mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsExplorerOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isExplorerOpen, mobileMenuOpen]);

  // Refs for Scroll Canvas Animation
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<(ImageBitmap | null)[]>(new Array(TOTAL_FRAMES).fill(null));
  const loadingSetRef = useRef<Set<number>>(new Set());
  const targetProgressRef = useRef(0);
  const currentFrameRef = useRef(0);
  const rafIdRef = useRef<number | null>(null);
  const lastDrawnFrameRef = useRef(-1);
  const lastPrioritizedFrameRef = useRef(-1);
  const isVisibleRef = useRef(true);
  const scrollMetricsRef = useRef({ top: 0, scrollableDist: 1 });
  const dimsRef = useRef({ w: 0, h: 0, dpr: 1 });
  const coverRectRef = useRef({ imgW: 0, imgH: 0, x: 0, y: 0, drawW: 0, drawH: 0 });

  // Progressive Frame Loading & Canvas Scroll-Linked Animation Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let isUnmounted = false;
    const isMobileViewport = window.innerWidth < 768;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const supportsImageBitmap = typeof createImageBitmap === "function";
    const blobsRef = new Array<Blob | null>(TOTAL_FRAMES).fill(null);

    // Helper: Build zero-padded frame filename (ezgif-frame-001.webp ... ezgif-frame-078.webp)
    const getFrameUrl = (idx: number) => {
      const paddedNum = String(idx + 1).padStart(3, "0");
      return `/frames/ezgif-frame-${paddedNum}.webp`;
    };

    // Update cached canvas dimensions & scroll container bounds on resize only (zero reflow during scroll)
    const updateDimensions = () => {
      if (!canvas) return;
      const isMobile = window.innerWidth < 768;
      // Source frames are 1280x720; cap DPR to avoid wasteful 4K canvas fill-rate
      const maxDpr = isMobile ? 1.25 : 1.5;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;

      const targetCanvasWidth = Math.round(w * dpr);
      const targetCanvasHeight = Math.round(h * dpr);

      if (canvas.width !== targetCanvasWidth || canvas.height !== targetCanvasHeight) {
        canvas.width = targetCanvasWidth;
        canvas.height = targetCanvasHeight;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";

      dimsRef.current = { w, h, dpr };
      coverRectRef.current.imgW = 0; // Invalidate cached cover rect when viewport changes

      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        scrollMetricsRef.current = {
          top: rect.top + window.scrollY,
          scrollableDist: Math.max(1, containerRef.current.offsetHeight - window.innerHeight),
        };
      }
    };
    updateDimensions();

    // Helper: Draw single pre-decoded ImageBitmap with cached cover geometry
    const drawImageCover = (bmp: ImageBitmap) => {
      if (dimsRef.current.w === 0 || dimsRef.current.h === 0) {
        updateDimensions();
      }
      const { w, h } = dimsRef.current;
      if (w === 0 || h === 0) return;

      const imgW = bmp.width;
      const imgH = bmp.height;
      if (imgW <= 0 || imgH <= 0) return;

      const cached = coverRectRef.current;
      if (cached.imgW !== imgW || cached.imgH !== imgH) {
        const scale = Math.max(w / imgW, h / imgH);
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        cached.imgW = imgW;
        cached.imgH = imgH;
        cached.drawW = drawW;
        cached.drawH = drawH;
        cached.x = (w - drawW) / 2;
        cached.y = (h - drawH) / 2;
      }

      ctx.drawImage(bmp, cached.x, cached.y, cached.drawW, cached.drawH);
    };

    // Find and draw target frame or nearest loaded frame
    const drawNearestFrame = (targetIndex: number) => {
      const clamped = Math.max(0, Math.min(TOTAL_FRAMES - 1, targetIndex));
      const directMatch = framesRef.current[clamped];

      if (directMatch) {
        drawImageCover(directMatch);
        lastDrawnFrameRef.current = clamped;
        return;
      }

      // Outward search for closest available loaded frame (guarantees zero black/blank frames)
      for (let offset = 1; offset < TOTAL_FRAMES; offset++) {
        const lower = clamped - offset;
        if (lower >= 0) {
          const lowerBmp = framesRef.current[lower];
          if (lowerBmp) {
            drawImageCover(lowerBmp);
            lastDrawnFrameRef.current = lower;
            return;
          }
        }
        const upper = clamped + offset;
        if (upper < TOTAL_FRAMES) {
          const upperBmp = framesRef.current[upper];
          if (upperBmp) {
            drawImageCover(upperBmp);
            lastDrawnFrameRef.current = upper;
            return;
          }
        }
      }
    };

    // Decode via fetch -> Blob -> createImageBitmap (bypasses GpuImageDecodeCache/LazyPixelRef completely)
    const MAX_CONCURRENT_DECODES = isMobileViewport ? 2 : 3;
    let activeLoads = 0;
    const pendingQueue: { index: number; priority: boolean; onReady?: () => void }[] = [];
    const queuedSet = new Set<number>();

    const decodeBlobToBitmap = async (blob: Blob): Promise<ImageBitmap> => {
      if (isMobileViewport) {
        try {
          return await createImageBitmap(blob, {
            resizeWidth: 854,
            resizeHeight: 480,
            resizeQuality: "medium",
          });
        } catch {
          return createImageBitmap(blob);
        }
      }
      return createImageBitmap(blob);
    };

    const pumpQueue = () => {
      if (isUnmounted) return;
      while (activeLoads < MAX_CONCURRENT_DECODES && pendingQueue.length > 0) {
        const job = pendingQueue.shift();
        if (!job) break;
        queuedSet.delete(job.index);
        if (framesRef.current[job.index] || loadingSetRef.current.has(job.index)) {
          continue;
        }

        activeLoads++;
        loadingSetRef.current.add(job.index);

        const runLoad = async () => {
          try {
            let blob = blobsRef[job.index];
            if (!blob) {
              const res = await fetch(getFrameUrl(job.index));
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              blob = await res.blob();
              blobsRef[job.index] = blob;
            }
            if (isUnmounted) return;

            let bmp: ImageBitmap;
            if (supportsImageBitmap) {
              bmp = await decodeBlobToBitmap(blob);
            } else {
              const img = new window.Image();
              const objUrl = URL.createObjectURL(blob);
              await new Promise<void>((resolve, reject) => {
                img.onload = () => resolve();
                img.onerror = () => reject(new Error("img load failed"));
                img.src = objUrl;
              });
              bmp = await createImageBitmap(img);
              URL.revokeObjectURL(objUrl);
            }

            if (isUnmounted) {
              bmp.close();
              return;
            }

            framesRef.current[job.index] = bmp;
            if (job.onReady) job.onReady();
            const currentTarget = Math.round(currentFrameRef.current);
            if (currentTarget === job.index && lastDrawnFrameRef.current !== job.index) {
              drawNearestFrame(job.index);
            }
          } catch {
            // Skip failed frame gracefully; drawNearestFrame falls back to adjacent frame
          } finally {
            loadingSetRef.current.delete(job.index);
            activeLoads = Math.max(0, activeLoads - 1);
            pumpQueue();
          }
        };

        void runLoad();
      }
    };

    const loadFrame = (index: number, onLoadCallback?: () => void, priority = false) => {
      if (isUnmounted || index < 0 || index >= TOTAL_FRAMES) return;
      if (framesRef.current[index] || loadingSetRef.current.has(index)) return;
      if (queuedSet.has(index)) {
        if (priority) {
          const existingIdx = pendingQueue.findIndex((item) => item.index === index);
          if (existingIdx > 0) {
            const [item] = pendingQueue.splice(existingIdx, 1);
            item.priority = true;
            pendingQueue.unshift(item);
          }
        }
        return;
      }

      queuedSet.add(index);
      const entry = { index, priority, onReady: onLoadCallback };
      if (priority) {
        pendingQueue.unshift(entry);
      } else {
        pendingQueue.push(entry);
      }
      pumpQueue();
    };

    // Priority loader around current scroll position (+/- 6 frames)
    const prioritizeFramesAround = (centerIndex: number) => {
      if (centerIndex === lastPrioritizedFrameRef.current) return;
      lastPrioritizedFrameRef.current = centerIndex;
      loadFrame(centerIndex, undefined, true);
      for (let r = 1; r <= 6; r++) {
        loadFrame(centerIndex + r, undefined, true);
        loadFrame(centerIndex - r, undefined, true);
      }
    };

    // Preloading Strategy:
    // 1. Immediately load & decode frame 001 and render it on ready
    loadFrame(
      0,
      () => {
        drawNearestFrame(0);
      },
      true
    );

    // 2. Defer cluster + idle preloading slightly past initial interactive paint to reduce main-thread TBT;
    // any scroll event immediately prioritizes nearby frames via handleScroll.
    let currentBatch = 1;
    let idleTimer: ReturnType<typeof setTimeout> | null = null;
    let preloadStarted = false;
    const batchSize = isMobileViewport ? 2 : 4;
    const preloadBatch = () => {
      if (isUnmounted || currentBatch >= TOTAL_FRAMES) return;
      const end = Math.min(currentBatch + batchSize, TOTAL_FRAMES);
      for (let i = currentBatch; i < end; i++) {
        loadFrame(i);
      }
      currentBatch = end;
      if (currentBatch < TOTAL_FRAMES) {
        if ("requestIdleCallback" in window) {
          (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(
            preloadBatch,
            { timeout: 600 }
          );
        } else {
          idleTimer = setTimeout(preloadBatch, isMobileViewport ? 140 : 60);
        }
      }
    };
    const startBackgroundPreload = () => {
      if (preloadStarted || isUnmounted) return;
      preloadStarted = true;
      [15, 30, 45, 60, 77].forEach((f) => loadFrame(f));
      preloadBatch();
    };
    idleTimer = setTimeout(startBackgroundPreload, isMobileViewport ? 2200 : 1100);

    // RequestAnimationFrame Adaptive Lerp Loop
    const loop = () => {
      if (!isVisibleRef.current || isUnmounted) {
        rafIdRef.current = null;
        return;
      }

      const targetFrame = targetProgressRef.current * (TOTAL_FRAMES - 1);
      if (prefersReducedMotion) {
        currentFrameRef.current = targetFrame;
        const frameToDraw = Math.round(targetFrame);
        if (frameToDraw !== lastDrawnFrameRef.current) {
          drawNearestFrame(frameToDraw);
        }
        rafIdRef.current = null;
        return;
      }

      const diff = targetFrame - currentFrameRef.current;
      const absDiff = Math.abs(diff);

      // Settle and sleep when within micro-threshold (preserves GPU/CPU)
      if (absDiff <= 0.03) {
        currentFrameRef.current = targetFrame;
        const frameToDraw = Math.round(targetFrame);
        if (frameToDraw !== lastDrawnFrameRef.current) {
          drawNearestFrame(frameToDraw);
        }
        rafIdRef.current = null;
        return;
      }

      // Responsive adaptive lerp: crisp tracking during fast scroll, silky smooth finish
      const lerpFactor = absDiff > 4 ? 0.36 : absDiff > 1.5 ? 0.25 : 0.18;
      currentFrameRef.current += diff * lerpFactor;

      const frameToDraw = Math.round(currentFrameRef.current);
      if (frameToDraw !== lastDrawnFrameRef.current) {
        drawNearestFrame(frameToDraw);
      }

      rafIdRef.current = requestAnimationFrame(loop);
    };

    // Wake up loop helper
    const wakeLoop = () => {
      if (!rafIdRef.current && isVisibleRef.current && !isUnmounted) {
        rafIdRef.current = requestAnimationFrame(loop);
      }
    };

    // Zero-reflow passive scroll listener using cached container bounds
    const handleScroll = () => {
      const { top, scrollableDist } = scrollMetricsRef.current;
      const scrolled = window.scrollY - top;
      const progress = Math.max(0, Math.min(1, scrolled / scrollableDist));
      targetProgressRef.current = progress;

      const targetFrame = Math.round(progress * (TOTAL_FRAMES - 1));
      if (scrolled > 8 || preloadStarted) {
        startBackgroundPreload();
        prioritizeFramesAround(targetFrame);
      }

      wakeLoop();
    };

    window.addEventListener("scroll", handleScroll, { passive: true });

    // Resize handler with cached dimensions
    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const handleResize = () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        updateDimensions();
        handleScroll();
        drawNearestFrame(Math.round(currentFrameRef.current));
      }, 80);
    };
    window.addEventListener("resize", handleResize, { passive: true });

    // IntersectionObserver: Pause loop when hero is off-screen (prevents GPU conflict with Taj Mahal)
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined" && containerRef.current) {
      observer = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isVisibleRef.current = entry.isIntersecting;
          if (entry.isIntersecting) {
            handleScroll();
            wakeLoop();
          } else {
            if (rafIdRef.current) {
              cancelAnimationFrame(rafIdRef.current);
              rafIdRef.current = null;
            }
          }
        },
        { threshold: 0.01 }
      );
      observer.observe(containerRef.current);
    }

    // Initial calculation and start loop
    handleScroll();
    wakeLoop();

    const frameBitmaps = framesRef.current;
    return () => {
      isUnmounted = true;
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleResize);
      if (resizeTimer) clearTimeout(resizeTimer);
      if (idleTimer) clearTimeout(idleTimer);
      if (observer) observer.disconnect();
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
      for (let i = 0; i < frameBitmaps.length; i++) {
        frameBitmaps[i]?.close();
        frameBitmaps[i] = null;
      }
    };
  }, []);

  return (
    <main className="relative min-h-screen w-full bg-[#09080B] text-[#FFFDFE] overflow-x-clip selection:bg-[#FF9FC7] selection:text-[#351D32]">
      {/* Outer scroll container creates generous scroll distance (400vh) for the 78-frame journey */}
      <div
        ref={containerRef}
        className="relative w-full h-[400vh] bg-[#09080B] text-[#FFFDFE] selection:bg-[#FF9FC7] selection:text-[#351D32]"
      >
      {/* Sticky Full-Viewport Container: Pinned on desktop/laptop while adapting cleanly on small phones */}
      <div className="sticky top-0 min-h-screen lg:h-screen w-full overflow-x-hidden lg:overflow-hidden flex flex-col justify-between">

        {/* ========================================================================= */}
        {/* 1. CINEMATIC SCROLL IMAGE SEQUENCE CANVAS (Behind all UI)                 */}
        {/* ========================================================================= */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none z-0 [transform:translateZ(0)]"
        />

        {/* Soft Sunset Illumination Layer & Reduced Translucent Charcoal Mask (15–25%) */}
        <div className="sakura-sunset-glow" />
        <div className="video-cinematic-mask pointer-events-none z-[1]" />
        <div className="film-grain pointer-events-none z-[2]" />

        {/* Soft Sakura, Peach & Lavender Evening Atmospheric Ambient Accents (GPU radial gradients, zero blur cost) */}
        <div className="absolute top-0 right-1/4 w-[600px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.12)_0%,transparent_70%)] rounded-full pointer-events-none z-[2]" />
        <div className="absolute -bottom-32 left-10 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(255,198,176,0.10)_0%,transparent_70%)] rounded-full pointer-events-none z-[2]" />
        <div className="absolute top-1/3 left-1/4 w-[400px] h-[400px] bg-[radial-gradient(circle,rgba(217,199,242,0.08)_0%,transparent_70%)] rounded-full pointer-events-none z-[2]" />

        {/* ========================================================================= */}
        {/* 2. OVERSIZED EDITORIAL BRAND TYPOGRAPHY: "TRIPORA" (Subtle 5–8% Opacity)  */}
        {/* ========================================================================= */}
        <div
          className="trip-oversized-brand top-16 sm:top-20 md:top-28 lg:top-24 left-1/2 -translate-x-1/2 tracking-[-0.04em] opacity-[0.07] pointer-events-none z-[3]"
          aria-hidden="true"
        >
          <span className="trip-oversized-brand-gradient">TRIPORA</span>
        </div>

        {/* ========================================================================= */}
        {/* 3. MINIMAL EDITORIAL NAVIGATION (Bright Sakura Sunset Palette)            */}
        {/* ========================================================================= */}
        <header className="relative z-40 w-full max-w-7xl mx-auto px-5 sm:px-10 lg:px-12 pt-4 sm:pt-7 pb-2 sm:pb-4">
          <nav className="flex items-center justify-between">
            {/* Brand Logo & Name */}
            <Link
              href={isOwnerMode ? "/owner" : "/"}
              className="min-h-[36px] flex items-center gap-3 group focus:outline-none py-1"
            >
              <span className="font-display font-black text-xl sm:text-2xl tracking-[0.14em] uppercase text-[#FFFDFE] transition-opacity duration-300 group-hover:opacity-85">
                TRIPORA
              </span>
              {isOwnerMode && (
                <span className="hidden lg:inline-block text-[10px] font-mono text-[#FF9FC7] tracking-widest uppercase pl-2 border-l border-white/20 whitespace-nowrap">
                  OWNER PORTAL
                </span>
              )}
            </Link>

            {/* Understated Editorial Navigation Links */}
            {isOwnerMode ? (
              <div className="hidden md:flex items-center gap-3.5 lg:gap-5 xl:gap-6">
                <a
                  href="#experiences"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection("experiences");
                  }}
                  className="text-xs uppercase font-medium tracking-[0.14em] lg:tracking-[0.18em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1 whitespace-nowrap"
                >
                  Overview
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </a>
                <Link
                  href="/owner/bookings"
                  className="text-xs uppercase font-medium tracking-[0.14em] lg:tracking-[0.18em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1 whitespace-nowrap"
                >
                  Bookings
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <Link
                  href="/owner/destinations"
                  className="text-xs uppercase font-medium tracking-[0.14em] lg:tracking-[0.18em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1 whitespace-nowrap"
                >
                  Destinations
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <Link
                  href="/owner/packages"
                  className="text-xs uppercase font-medium tracking-[0.14em] lg:tracking-[0.18em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1 whitespace-nowrap"
                >
                  Packages
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <Link
                  href="/owner/custom-trips"
                  className="text-xs uppercase font-medium tracking-[0.14em] lg:tracking-[0.18em] text-[#FFD1E3] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1 whitespace-nowrap"
                >
                  Custom Quotes
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <div className="flex items-center gap-2 pl-2 border-l border-white/15 flex-shrink-0">
                  <Link
                    href="/"
                    className="hidden lg:inline-flex px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[#E8CBD8] hover:text-white transition-colors whitespace-nowrap"
                  >
                    Customer Site ↗
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleOwnerLogout()}
                    className="px-3 py-1.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-[#FF6FAE]/20 hover:bg-[#FF6FAE]/30 border border-[#FF6FAE]/45 text-[#FFD1E3] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-6 lg:gap-8">
                {["Destinations", "Experiences", "Explore", "About"].map((link) => (
                  <a
                    key={link}
                    href={`#${link.toLowerCase()}`}
                    onClick={(e) => {
                      e.preventDefault();
                      scrollToSection(link.toLowerCase());
                    }}
                    className="text-xs uppercase font-medium tracking-[0.2em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1"
                  >
                    {link}
                    <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                  </a>
                ))}
                <Link
                  href="/packages"
                  className="text-xs uppercase font-medium tracking-[0.2em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1"
                >
                  Packages
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <Link
                  href="/bookings"
                  className="text-xs uppercase font-medium tracking-[0.2em] text-[#FFD1E3] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1"
                >
                  Bookings
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <Link
                  href="/trips"
                  data-testid="home-cart-link"
                  className="text-xs uppercase font-medium tracking-[0.2em] text-[#FFF5FA] hover:text-[#FF9FC7] transition-colors duration-200 relative group py-1 inline-flex items-center gap-1.5"
                >
                  <svg className="w-4 h-4 text-[#FF9FC7]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.5 6h13M9 21a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z" />
                  </svg>
                  <span>Cart</span>
                  {trips.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-[#FF6FAE]/25 border border-[#FF9FC7]/50 text-[10px] font-mono text-[#FFD1E3]">
                      {trips.length}
                    </span>
                  )}
                  <span className="absolute bottom-0 left-0 w-0 h-[1px] bg-[#FF9FC7] transition-all duration-300 group-hover:w-full" />
                </Link>
                <CustomerAccountMenu compact />
              </div>
            )}

            {/* Mobile Hamburger Menu Button */}
            <div className="md:hidden flex items-center">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-2 rounded-lg bg-white/10 border border-white/15 text-[#FFF5FA] hover:text-white focus:outline-none"
                aria-label="Toggle navigation"
                aria-expanded={mobileMenuOpen}
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4 7h16M4 12h16M4 17h16" />
                  )}
                </svg>
              </button>
            </div>
          </nav>

          {/* Mobile Navigation Drawer */}
          {mobileMenuOpen && (
            <div className="md:hidden absolute left-5 right-5 top-full mt-2 z-50 p-5 rounded-2xl bg-[#23121e]/95 backdrop-blur-2xl border border-[#FFD1E3]/25 shadow-2xl animate-in fade-in slide-in-from-top-3 duration-200">
              {isOwnerMode ? (
                <div className="flex flex-col gap-3">
                  <a
                    href="#experiences"
                    onClick={(e) => {
                      e.preventDefault();
                      setMobileMenuOpen(false);
                      scrollToSection("experiences");
                    }}
                    className="px-3 py-2 text-sm tracking-widest uppercase font-medium text-[#FFF5FA] hover:text-[#FF9FC7] hover:bg-white/5 rounded-lg transition-colors"
                  >
                    Overview
                  </a>
                  <Link
                    href="/owner/bookings"
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-3 py-2 text-sm tracking-widest uppercase font-medium text-[#FFF5FA] hover:text-[#FF9FC7] hover:bg-white/5 rounded-lg transition-colors"
                  >
                    Bookings
                  </Link>
                  <Link
                    href="/owner/destinations"
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-3 py-2 text-sm tracking-widest uppercase font-medium text-[#FFF5FA] hover:text-[#FF9FC7] hover:bg-white/5 rounded-lg transition-colors"
                  >
                    Destinations
                  </Link>
                  <Link
                    href="/owner/packages"
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-3 py-2 text-sm tracking-widest uppercase font-medium text-[#FFF5FA] hover:text-[#FF9FC7] hover:bg-white/5 rounded-lg transition-colors"
                  >
                    Packages
                  </Link>
                  <Link
                    href="/owner/custom-trips"
                    onClick={() => setMobileMenuOpen(false)}
                    className="px-3 py-2 text-sm tracking-widest uppercase font-medium text-[#FFD1E3] hover:text-[#FF9FC7] hover:bg-white/5 rounded-lg transition-colors"
                  >
                    Custom Quotes
                  </Link>
                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <Link
                      href="/"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-white"
                    >
                      Customer Site ↗
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        void handleOwnerLogout();
                      }}
                      className="px-3 py-1.5 rounded-full text-xs font-mono uppercase tracking-wider bg-[#FF6FAE]/20 border border-[#FF6FAE]/40 text-[#FFD1E3] cursor-pointer"
                    >
                      Sign Out
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  {["Destinations", "Experiences", "Explore", "About"].map((link) => (
                    <a
                      key={link}
                      href={`#${link.toLowerCase()}`}
                      onClick={(e) => {
                        e.preventDefault();
                        setMobileMenuOpen(false);
                        scrollToSection(link.toLowerCase());
                      }}
                      className="px-3 py-2 text-sm tracking-widest uppercase font-medium text-[#FFF5FA] hover:text-[#FF9FC7] hover:bg-white/5 rounded-lg transition-colors"
                    >
                      {link}
                    </a>
                  ))}
                  <div className="pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
                    <Link
                      href="/packages"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-xs font-mono uppercase tracking-wider text-[#FFD1E3] hover:text-white"
                    >
                      Packages
                    </Link>
                    <Link
                      href="/bookings"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
                    >
                      Bookings
                    </Link>
                    <Link
                      href="/trips"
                      onClick={() => setMobileMenuOpen(false)}
                      className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] hover:text-white inline-flex items-center gap-1.5"
                    >
                      <svg className="w-3.5 h-3.5 text-[#FF9FC7]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.9} aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.5 6h13M9 21a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z" />
                      </svg>
                      <span>Cart ({trips.length})</span>
                    </Link>
                  </div>
                  <div className="pt-2 border-t border-white/10">
                    <CustomerAccountMenu compact onAction={() => setMobileMenuOpen(false)} />
                  </div>
                </div>
              )}
            </div>
          )}
        </header>

        {/* ========================================================================= */}
        {/* 4. MAIN HERO SECTION (Editorial hierarchy, spacious, high-end travel film)*/}
        {/* ========================================================================= */}
        <section className="relative z-30 w-full max-w-7xl mx-auto px-5 sm:px-10 lg:px-12 py-2 sm:py-12 md:py-14 lg:py-16 flex-1 flex flex-col justify-center animate-editorial-reveal">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-8 lg:gap-10 items-end">

            {/* Left Column: Headline, Badge, Description, CTA */}
            <div className="lg:col-span-6 xl:col-span-6 flex flex-col items-start">

              {/* Bright Glass AI Badge */}
              <div className="editorial-badge mb-2.5 sm:mb-8">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE] animate-pulse will-change-[opacity] shadow-[0_0_8px_rgba(255,111,174,0.9)]" />
                <span className="text-[#FFFDFE]">
                  {isOwnerMode
                    ? ownerLoading
                      ? "OWNER PORTAL • SYNCING DATABASE"
                      : ownerOverview
                        ? `OWNER PORTAL • ${ownerOverview.source === "supabase" ? "SUPABASE LIVE" : "LIVE DATABASE"}`
                        : "OWNER PORTAL • OPERATIONS"
                    : "CURATED TRAVEL EXPERIENCES"}
                </span>
              </div>

              {/* Concise Cinematic Headline: Pure Warm White + Bright Sakura Pink */}
              <h1 className="font-display font-extrabold text-3xl sm:text-5xl md:text-6xl lg:text-7xl xl:text-[4.75rem] tracking-[-0.035em] leading-[1.04] text-[#FFFDFE] mb-2.5 sm:mb-8">
                {isOwnerMode ? (
                  <>
                    OPERATE BEYOND
                    <br />
                    <span className="text-[#FF9FC7] drop-shadow-[0_0_35px_rgba(255,159,199,0.20)]">
                      THE ORDINARY.
                    </span>
                  </>
                ) : (
                  <>
                    TRAVEL BEYOND
                    <br />
                    <span className="text-[#FF9FC7] drop-shadow-[0_0_35px_rgba(255,159,199,0.20)]">
                      THE ORDINARY.
                    </span>
                  </>
                )}
              </h1>

              {/* Short Supporting Description in Crisp Warm White */}
              <p className="text-[#FFFDFE]/90 text-xs sm:text-lg md:text-xl font-normal leading-relaxed max-w-xl mb-4 sm:mb-11 tracking-wide">
                {isOwnerMode
                  ? ownerOverview
                    ? `Live telemetry across ${ownerOverview.metrics.totalBookings} bookings, ${ownerOverview.metrics.totalCustomers} customers, ${ownerOverview.metrics.activePackages} active packages, and ${ownerOverview.metrics.pendingCustomRequests} custom quotes awaiting review.`
                    : "Manage live customer bookings, verified revenue and demo transactions, travel packages, destinations, and custom trip quotations."
                  : "Find amazing places and plan unforgettable journeys tailored to your pace and style."}
              </p>

              {/* Premium CTA Row */}
              {isOwnerMode ? (
                <div className="flex flex-wrap items-center gap-6 sm:gap-9">
                  <Link
                    href="/owner/bookings"
                    className="btn-tripora-cta group"
                    id="btn-owner-manage-bookings"
                  >
                    <span>MANAGE BOOKINGS</span>
                    <svg
                      className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2.4}
                        d="M14 5l7 7m0 0l-7 7m7-7H3"
                      />
                    </svg>
                  </Link>

                  <Link
                    href="/owner/custom-trips"
                    className="link-explore-destinations group"
                  >
                    <span className="text-[#FFFDFE]">CUSTOM QUOTES</span>
                    <span className="text-[#FF9FC7] transition-transform duration-300 group-hover:translate-x-1 group-hover:text-[#FFD1E3]">
                      →
                    </span>
                  </Link>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-6 sm:gap-9">
                  {/* Primary CTA: START EXPLORING (Bright Sakura Gradient #FFD1E3 → #FF6FAE) */}
                  <button
                    onClick={() => handleOpenDiscoveryModal()}
                    className="btn-tripora-cta group"
                    id="btn-start-exploring"
                  >
                    <span>START EXPLORING</span>
                    <svg
                      className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2.4}
                        d="M14 5l7 7m0 0l-7 7m7-7H3"
                      />
                    </svg>
                  </button>

                  {/* Secondary Text Link: EXPLORE DESTINATIONS → */}
                  <button
                    onClick={() => scrollToSection("explore")}
                    className="link-explore-destinations group"
                  >
                    <span className="text-[#FFFDFE]">FIND PLACES TO VISIT</span>
                    <span className="text-[#FF9FC7] transition-transform duration-300 group-hover:translate-x-1 group-hover:text-[#FFD1E3]">
                      →
                    </span>
                  </button>
                </div>
              )}

            </div>

            {/* Right Column: Compact Square Destination Telemetry & Interactive Preview */}
            <div className="lg:col-span-6 xl:col-span-6 flex flex-col items-start lg:items-end justify-end">
              {isOwnerMode ? (
                <div className="destination-preview-card p-4 sm:p-5 w-full max-w-[520px] flex flex-col">
                  {/* Card Header */}
                  <div className="flex items-center justify-between mb-3 text-xs font-mono">
                    <span className="text-[#FF9FC7] tracking-wider uppercase font-semibold flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF9FC7] shadow-[0_0_8px_rgba(255,159,199,0.8)]" />
                      DATABASE SNAPSHOT
                    </span>
                    <span className="text-[#FFD1E3] tracking-widest">
                      {ownerLoading
                        ? "LOADING..."
                        : ownerError
                          ? "SYNC ERROR"
                          : ownerOverview?.source === "supabase"
                            ? "SUPABASE LIVE"
                            : "LIVE STORE"}
                    </span>
                  </div>

                  {/* Main Section: Live DB Summary (Left) + Full-Bleed 190x190 Square Image (Right) */}
                  <div className="flex flex-row items-center justify-between gap-4 sm:gap-5">
                    <div className="flex-1 min-w-0 space-y-2">
                      {ownerLoading ? (
                        <div className="space-y-2">
                          <h2 className="font-display font-bold text-xl sm:text-2xl text-[#FFFDFE] tracking-tight leading-tight">
                            Syncing Database
                          </h2>
                          <p className="text-xs text-[#E8CBD8]">
                            Loading live bookings, customers, packages &amp; revenue...
                          </p>
                        </div>
                      ) : ownerError || !ownerOverview ? (
                        <div className="space-y-2">
                          <h2 className="font-display font-bold text-lg sm:text-xl text-[#FFD1E3] tracking-tight leading-tight">
                            Unable to Load Metrics
                          </h2>
                          <p className="text-xs text-[#E8CBD8] leading-relaxed">
                            {ownerError || "Overview unavailable."}
                          </p>
                          <button
                            type="button"
                            onClick={() => void loadOwnerOverview()}
                            className="px-3 py-1.5 rounded-full bg-[#FF6FAE]/25 border border-[#FF6FAE]/50 text-[11px] font-mono text-[#FFFDFE] cursor-pointer"
                          >
                            Retry Sync
                          </button>
                        </div>
                      ) : ownerPreviewSlide === 0 ? (
                        <>
                          <div>
                            <h2 className="font-display font-bold text-xl sm:text-2xl text-[#FFFDFE] tracking-tight leading-tight">
                              Bookings &amp; Customers
                            </h2>
                            <p className="text-xs text-[#E8CBD8] tracking-wide mt-0.5">
                              {ownerOverview.metrics.confirmedBookings} confirmed • {ownerOverview.metrics.pendingBookings} pending review
                            </p>
                          </div>
                          <p className="text-xs text-[#FFFDFE]/90 leading-relaxed italic border-l-2 border-[#FF9FC7]/55 pl-3">
                            &ldquo;{ownerOverview.metrics.totalBookings} reservations across {ownerOverview.metrics.totalCustomers} registered customer profiles.&rdquo;
                          </p>
                        </>
                      ) : ownerPreviewSlide === 1 ? (
                        <>
                          <div>
                            <h2 className="font-display font-bold text-xl sm:text-2xl text-[#FFFDFE] tracking-tight leading-tight">
                              Revenue &amp; Demo Split
                            </h2>
                            <p className="text-xs text-[#E8CBD8] tracking-wide mt-0.5">
                              {ownerOverview.metrics.paymentsVerified} verified • {ownerOverview.metrics.demoTransactionsCount} demo txns
                            </p>
                          </div>
                          <p className="text-xs text-[#FFFDFE]/90 leading-relaxed italic border-l-2 border-[#FF9FC7]/55 pl-3">
                            &ldquo;Demo simulator transactions remain isolated from real revenue totals.&rdquo;
                          </p>
                        </>
                      ) : (
                        <>
                          <div>
                            <h2 className="font-display font-bold text-xl sm:text-2xl text-[#FFFDFE] tracking-tight leading-tight">
                              Packages &amp; Quotes
                            </h2>
                            <p className="text-xs text-[#E8CBD8] tracking-wide mt-0.5">
                              {ownerOverview.metrics.activePackages}/{ownerOverview.metrics.totalPackages} active • {ownerOverview.metrics.activeDestinations} destinations
                            </p>
                          </div>
                          <p className="text-xs text-[#FFFDFE]/90 leading-relaxed italic border-l-2 border-[#FF9FC7]/55 pl-3">
                            &ldquo;{ownerOverview.metrics.pendingCustomRequests} custom requests awaiting quotation out of {ownerOverview.metrics.customTripRequests} total.&rdquo;
                          </p>
                        </>
                      )}
                    </div>

                    {/* Full-Bleed Square 1:1 Destination Image Container (190x190px on desktop) */}
                    <div className="relative aspect-square w-[132px] h-[132px] sm:w-[190px] sm:h-[190px] rounded-2xl overflow-hidden p-0 m-0 flex-shrink-0 group">
                      <Image
                        src={resolveDestinationImage(
                          activeDestination.id,
                          activeDestination.image || activeDestination.image_url
                        )}
                        alt={`${activeDestination.name} — ${activeDestination.region}`}
                        fill
                        sizes="(max-width: 640px) 132px, 190px"
                        priority
                        className="block w-full h-full object-cover object-center p-0 m-0 transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                  </div>

                  {/* Bottom Metrics & Switcher */}
                  <div className="mt-3.5 pt-3 border-t border-white/10">
                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                      {ownerOverview ? (
                        ownerPreviewSlide === 0 ? (
                          <>
                            <div>
                              <span className="text-[#E8CBD8] block uppercase">Total Bookings</span>
                              <span className="text-[#FF9FC7] font-semibold">
                                {ownerOverview.metrics.totalBookings}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#E8CBD8] block uppercase">Total Customers</span>
                              <span className="text-[#FF9FC7] font-semibold">
                                {ownerOverview.metrics.totalCustomers}
                              </span>
                            </div>
                          </>
                        ) : ownerPreviewSlide === 1 ? (
                          <>
                            <div>
                              <span className="text-[#E8CBD8] block uppercase">Real Revenue</span>
                              <span className="text-emerald-300 font-semibold">
                                {formatINR(ownerOverview.metrics.realRevenueInr || 0)}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#E8CBD8] block uppercase">Demo Volume</span>
                              <span className="text-[#7EEAE4] font-semibold">
                                {formatINR(ownerOverview.metrics.demoVolumeInr || 0)}
                              </span>
                            </div>
                          </>
                        ) : (
                          <>
                            <div>
                              <span className="text-[#E8CBD8] block uppercase">Active Packages</span>
                              <span className="text-[#FF9FC7] font-semibold">
                                {ownerOverview.metrics.activePackages}
                              </span>
                            </div>
                            <div>
                              <span className="text-[#E8CBD8] block uppercase">Pending Quotes</span>
                              <span className="text-[#FF9FC7] font-semibold">
                                {ownerOverview.metrics.pendingCustomRequests}
                              </span>
                            </div>
                          </>
                        )
                      ) : (
                        <>
                          <div>
                            <span className="text-[#E8CBD8] block uppercase">Total Bookings</span>
                            <span className="text-[#FF9FC7] font-semibold">—</span>
                          </div>
                          <div>
                            <span className="text-[#E8CBD8] block uppercase">Total Customers</span>
                            <span className="text-[#FF9FC7] font-semibold">—</span>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 mt-3 pt-2.5 border-t border-white/5">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#E8CBD8] mr-1">
                        View:
                      </span>
                      {([0, 1, 2] as const).map((idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setOwnerPreviewSlide(idx)}
                          className={`text-[11px] font-mono px-2.5 py-1 rounded-md transition-all duration-200 cursor-pointer ${
                            ownerPreviewSlide === idx
                              ? "bg-[#FF9FC7]/[0.25] border border-[#FF9FC7] text-[#FFFDFE] font-bold shadow-[0_0_12px_rgba(255,159,199,0.30)]"
                              : "bg-white/[0.06] hover:bg-white/[0.12] text-[#E8CBD8] hover:text-[#FFFDFE] border border-[#FFD1E3]/20"
                          }`}
                        >
                          0{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="destination-preview-card p-4 sm:p-5 w-full max-w-[520px] flex flex-col">

                  {/* Card Header: Current Discovery & Time Label */}
                  <div className="flex items-center justify-between mb-3 text-xs font-mono">
                    <span className="text-[#FF9FC7] tracking-wider uppercase font-semibold flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#FF9FC7] shadow-[0_0_8px_rgba(255,159,199,0.8)]" />
                      CURRENT DISCOVERY
                    </span>
                    <span className="text-[#FFD1E3] tracking-widest">
                      {activeDestination.season}
                    </span>
                  </div>

                  {/* Main Section: Destination Details (Left) + Full-Bleed 190x190 Square Image (Right) */}
                  <div className="flex flex-row items-center justify-between gap-4 sm:gap-5">
                    <div className="flex-1 min-w-0 space-y-2">
                      <div>
                        <h2 className="font-display font-bold text-xl sm:text-2xl text-[#FFFDFE] tracking-tight leading-tight">
                          {activeDestination.name}
                        </h2>
                        <p className="text-xs text-[#E8CBD8] tracking-wide mt-0.5">
                          {activeDestination.region}
                        </p>
                      </div>

                      <p className="text-xs text-[#FFFDFE]/90 leading-relaxed italic border-l-2 border-[#FF9FC7]/55 pl-3">
                        &ldquo;{activeDestination.highlight}&rdquo;
                      </p>
                    </div>

                    {/* Full-Bleed Square 1:1 Destination Image Container (190x190px on desktop) */}
                    <div className="relative aspect-square w-[132px] h-[132px] sm:w-[190px] sm:h-[190px] rounded-2xl overflow-hidden p-0 m-0 flex-shrink-0 group">
                      <Image
                        src={resolveDestinationImage(
                          activeDestination.id,
                          activeDestination.image || activeDestination.image_url
                        )}
                        alt={`${activeDestination.name} — ${activeDestination.region}`}
                        fill
                        sizes="(max-width: 640px) 132px, 190px"
                        priority
                        className="block w-full h-full object-cover object-center p-0 m-0 transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                      />
                    </div>
                  </div>

                  {/* Bottom Metrics & Interactive Switcher */}
                  <div className="mt-3.5 pt-3 border-t border-white/10">
                    {/* Destination Summary Details */}
                    <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                      <div className="min-w-0">
                        <span className="text-[#E8CBD8] block uppercase">Location</span>
                        <span className="text-[#FF9FC7] font-semibold truncate block">{activeDestination.region}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[#E8CBD8] block uppercase">Best Season</span>
                        <span className="text-[#FF9FC7] font-semibold truncate block">{activeDestination.season}</span>
                      </div>
                    </div>

                    {/* Interactive Destination Switcher */}
                    <div className="flex items-center gap-1.5 mt-3 pt-2.5 border-t border-white/5">
                      <span className="text-[10px] font-mono uppercase tracking-wider text-[#E8CBD8] mr-1">
                        Select:
                      </span>
                      {featuredDestinations.map((dest, idx) => (
                        <button
                          key={dest.id}
                          onClick={() => void handleSelectHeroDestination(dest)}
                          className={`text-[11px] font-mono px-2.5 py-1 rounded-md transition-all duration-200 ${
                            activeDestination.id === dest.id
                              ? "bg-[#FF9FC7]/[0.25] border border-[#FF9FC7] text-[#FFFDFE] font-bold shadow-[0_0_12px_rgba(255,159,199,0.30)]"
                              : "bg-white/[0.06] hover:bg-white/[0.12] text-[#E8CBD8] hover:text-[#FFFDFE] border border-[#FFD1E3]/20"
                          }`}
                        >
                          0{idx + 1}
                        </button>
                      ))}
                    </div>
                  </div>

                </div>
              )}
            </div>

          </div>
        </section>

        {/* ========================================================================= */}
        {/* 5. BOTTOM EDITORIAL STATUS BAR (Cinematic, minimal luxury)                */}
        {/* ========================================================================= */}
        <footer className="relative z-30 w-full max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 pb-7 pt-4">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-5 border-t border-white/10 text-xs font-mono text-[#E8CBD8]">

            {/* Left: Atmospheric State */}
            <div className="flex items-center gap-3">
              <span className="inline-block w-2 h-2 rounded-full bg-[#FF9FC7] shadow-[0_0_8px_rgba(255,159,199,0.8)]" />
              <span className="text-[#FFFDFE] font-medium tracking-wider uppercase">
                {isOwnerMode
                  ? `OWNER OPERATIONS ENGINE • ${ownerOverview?.source === "supabase" ? "SUPABASE LIVE" : "LIVE STORE"}`
                  : "CINEMATIC TRAVEL ENGINE • 4K HDR"}
              </span>
            </div>

            {/* Center: Geographic Metadata */}
            <div className="hidden md:flex items-center gap-6 text-[11px] tracking-widest uppercase text-[#E8CBD8]">
              {isOwnerMode ? (
                <>
                  <span className="text-[#FF9FC7] font-semibold">REAL REVENUE SEPARATED</span>
                  <span className="text-white/20">•</span>
                  <span>DEMO PAYMENTS ISOLATED</span>
                  <span className="text-white/20">•</span>
                  <span>DB ROLE VERIFIED</span>
                </>
              ) : (
                <>
                  <span className="text-[#FF9FC7] font-semibold">SAKURA EVENING LIGHT</span>
                  <span className="text-white/20">•</span>
                  <span>CUSTOM TRIP PLANS</span>
                  <span className="text-white/20">•</span>
                  <span>CURATED ROUTES</span>
                </>
              )}
            </div>

            {/* Right: Copyright / Luxury Brand Mark */}
            <div className="text-right text-[11px] tracking-widest uppercase text-[#E8CBD8]">
              {isOwnerMode ? "TRIPORA © 2026 • OWNER PORTAL" : "TRIPORA © 2026 • TRAVEL ELEVATED"}
            </div>

          </div>
        </footer>

      </div>
    </div>

    {/* ========================================================================= */}
    {/* 6. IMMERSIVE TRAVEL DISCOVERY MODAL (Bright Sakura Sunset Theme)           */}
    {/* ========================================================================= */}
    {!isOwnerMode && isExplorerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-2xl animate-in fade-in duration-300"
          onClick={() => setIsExplorerOpen(false)}
        >
          <div
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto custom-scrollbar bg-[#23121e]/95 border border-[#FFD1E3]/35 rounded-3xl p-6 sm:p-9 shadow-[0_25px_70px_rgba(0,0,0,0.95)] text-left animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-white/10 mb-5">
              <div>
                <span className="text-[10px] font-mono tracking-[0.2em] text-[#FF9FC7] uppercase block mb-1">
                  TRIPORA INTELLIGENT DISCOVERY
                </span>
                <h3 className="font-display font-bold text-2xl text-[#FFFDFE]">
                  Find Your Next Cinematic Journey
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsExplorerOpen(false)}
                aria-label="Close discovery modal"
                className="w-9 h-9 rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors text-sm"
              >
                ✕
              </button>
            </div>

            {/* Modal Sub-Navigation Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setModalTab("discover")}
                  className={`text-[10px] sm:text-[11px] font-mono uppercase tracking-wider px-2.5 sm:px-3 py-1.5 rounded-full border whitespace-nowrap transition-all ${
                    modalTab === "discover"
                      ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE] font-semibold"
                      : "bg-white/[0.04] border-white/10 text-[#E8CBD8] hover:text-white"
                  }`}
                >
                  Discover &amp; Plan
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("saved")}
                  className={`text-[10px] sm:text-[11px] font-mono uppercase tracking-wider px-2.5 sm:px-3 py-1.5 rounded-full border whitespace-nowrap transition-all ${
                    modalTab === "saved"
                      ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE] font-semibold"
                      : "bg-white/[0.04] border-white/10 text-[#E8CBD8] hover:text-white"
                  }`}
                >
                  Saved ({favorites.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModalTab("trips")}
                  className={`text-[10px] sm:text-[11px] font-mono uppercase tracking-wider px-2.5 sm:px-3 py-1.5 rounded-full border whitespace-nowrap transition-all inline-flex items-center gap-1.5 ${
                    modalTab === "trips"
                      ? "bg-[#FF9FC7]/25 border-[#FF9FC7] text-[#FFFDFE] font-semibold"
                      : "bg-white/[0.04] border-white/10 text-[#E8CBD8] hover:text-white"
                  }`}
                >
                  <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-1.5 6h13M9 21a1 1 0 100-2 1 1 0 000 2zm9 0a1 1 0 100-2 1 1 0 000 2z" />
                  </svg>
                  Cart ({trips.length})
                </button>
              </div>
              <Link
                href="/trips"
                onClick={() => setIsExplorerOpen(false)}
                className="text-[11px] font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3] transition-colors"
              >
                Open Cart →
              </Link>
            </div>

            {modalTab === "discover" && !generatedItinerary && (
              <>
                {/* Search & Mood Input Bar */}
                <div className="mb-5">
                  <label className="block text-xs font-mono uppercase tracking-wider text-[#E8CBD8] mb-2">
                    Describe your desired travel mood or landscape:
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="e.g. Cherry blossom stroll through Kyoto lantern-lit temples..."
                      className="w-full rounded-2xl bg-black/40 border border-white/20 px-4 py-3.5 pr-16 text-sm text-[#FFFDFE] placeholder-zinc-400 focus:outline-none focus:border-[#FF9FC7] focus:ring-1 focus:ring-[#FF9FC7] font-sans"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#E8CBD8] hover:text-white px-2 py-1 rounded-md bg-white/5"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Curated AI Journey Highlights */}
                <div className="space-y-3 mb-6">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono uppercase tracking-wider text-[#E8CBD8] block">
                      {searchQuery.trim()
                        ? `Matching Expeditions (${modalDestinations.length}):`
                        : "Featured Cinematic Expeditions:"}
                    </span>
                    <span className="text-[10px] font-mono text-[#FF9FC7]">
                      Selected: {activeDestination.name}
                    </span>
                  </div>

                  {searchLoading && (
                    <div className="p-5 rounded-xl bg-white/[0.03] border border-white/10 text-xs font-mono text-[#E8CBD8] text-center">
                      Searching destinations...
                    </div>
                  )}

                  {!searchLoading && searchError && (
                    <div className="p-4 rounded-xl bg-[#FF6FAE]/10 border border-[#FF6FAE]/40 text-xs text-[#FFD1E3] flex items-center justify-between gap-3">
                      <span>{searchError}</span>
                      <button
                        type="button"
                        onClick={() => void fetchModalDestinations(searchQuery)}
                        className="text-[11px] font-mono uppercase underline text-white"
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {!searchLoading && !searchError && modalDestinations.length === 0 && (
                    <div className="p-6 rounded-xl bg-white/[0.03] border border-white/10 text-center space-y-2">
                      <p className="text-sm text-[#FFFDFE] font-medium">
                        No destinations matched &ldquo;{searchQuery}&rdquo;
                      </p>
                      <p className="text-xs text-[#E8CBD8]/80">
                        Try searching for Kyoto, Dolomites, Agra, sunset, marble, or glacial lakes.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="mt-1 inline-flex text-[11px] font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3] underline"
                      >
                        Show all destinations
                      </button>
                    </div>
                  )}

                  {!searchLoading && !searchError && modalDestinations.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[280px] overflow-y-auto custom-scrollbar pr-1">
                      {modalDestinations.map((dest) => {
                        const isSelected = activeDestination.id === dest.id;
                        const saved = isFavorite(dest.id);
                        const cardImage = resolveDestinationImage(
                          dest.id,
                          dest.image || dest.image_url
                        );
                        return (
                          <div
                            key={dest.id}
                            onClick={() => setActiveDestination(dest)}
                            className={`p-3 rounded-xl cursor-pointer transition-all duration-200 group border flex items-center gap-3 ${
                              isSelected
                                ? "bg-[#FF9FC7]/20 border-[#FF9FC7] shadow-[0_0_16px_rgba(255,159,199,0.25)]"
                                : "bg-white/[0.04] hover:bg-[#FF9FC7]/15 border-white/10 hover:border-[#FF9FC7]/50"
                            }`}
                          >
                            {/* Destination Thumbnail */}
                            <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-white/15 flex-shrink-0 bg-black/30">
                              <Image
                                src={cardImage}
                                alt={`${dest.name} — ${dest.region}`}
                                fill
                                sizes="72px"
                                loading="lazy"
                                className="object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            </div>

                            {/* Card Info */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 text-xs mb-1">
                                <span className="font-semibold text-[#FFFDFE] group-hover:text-[#FFD1E3] truncate">
                                  {dest.name}
                                </span>
                                <div className="flex items-center gap-1.5 flex-shrink-0">
                                  <span className="text-[10px] font-mono text-[#E8CBD8]">
                                    {dest.season}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void toggleFavorite(dest.id);
                                    }}
                                    aria-label={saved ? `Remove ${dest.name} from favorites` : `Save ${dest.name} to favorites`}
                                    title={saved ? "Saved to favorites" : "Save destination"}
                                    className={`w-6 h-6 rounded-full flex items-center justify-center border transition-colors ${
                                      saved
                                        ? "bg-[#FF6FAE]/25 border-[#FF6FAE] text-[#FF6FAE]"
                                        : "bg-white/5 border-white/15 text-white/60 hover:text-white"
                                    }`}
                                  >
                                    <svg
                                      className={`w-3 h-3 ${saved ? "fill-[#FF6FAE]" : "fill-none"}`}
                                      viewBox="0 0 24 24"
                                      stroke="currentColor"
                                    >
                                      <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        strokeWidth={2}
                                        d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
                                      />
                                    </svg>
                                  </button>
                                </div>
                              </div>
                              <p className="text-[11px] text-[#E8CBD8] line-clamp-2 leading-snug">
                                {dest.highlight || dest.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {tripError && (
                  <div className="mb-4 p-3 rounded-xl bg-[#FF6FAE]/15 border border-[#FF6FAE]/40 text-xs text-[#FFD1E3]">
                    {tripError}
                  </div>
                )}

                {/* Modal Actions */}
                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setIsExplorerOpen(false)}
                    className="text-xs uppercase tracking-wider font-semibold text-[#E8CBD8] hover:text-[#FFFDFE]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={isPlanningTrip}
                    onClick={() => void handleLaunchExperience()}
                    className="btn-tripora-cta !py-2.5 !px-6 !text-xs disabled:opacity-60"
                  >
                    {isPlanningTrip ? "Creating Trip Plan..." : "Create Trip Plan →"}
                  </button>
                </div>
              </>
            )}

            {modalTab === "discover" && generatedItinerary && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-[#FF9FC7]">
                      {generatedItinerary.bestWindow} • {generatedItinerary.pacing}
                    </span>
                    <h4 className="font-display font-bold text-xl text-[#FFFDFE] mt-0.5">
                      {generatedItinerary.title}
                    </h4>
                    <p className="text-xs text-[#E8CBD8] mt-0.5">{generatedItinerary.subtitle}</p>
                  </div>
                  {tripSaveStatus && (
                    <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/40 text-[#FFD1E3]">
                      {tripSaveStatus.storage === "supabase" ? "Saved to Cloud" : "Saved Locally"}
                    </span>
                  )}
                </div>

                <div className="space-y-3 max-h-[340px] sm:max-h-[360px] overflow-y-auto custom-scrollbar pr-1">
                  {generatedItinerary.days.map((day) => (
                    <ItineraryDayCard
                      key={day.day}
                      destinationId={generatedItinerary.destinationId}
                      destinationName={generatedItinerary.destinationName}
                      day={day}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setGeneratedItinerary(null)}
                    className="text-xs uppercase tracking-wider font-semibold text-[#E8CBD8] hover:text-[#FFFDFE]"
                  >
                    ← Plan Another
                  </button>
                  <div className="flex flex-wrap items-center gap-3">
                    <Link
                      href={`/custom-trips?destinationId=${encodeURIComponent(generatedItinerary.destinationId)}&mood=${encodeURIComponent(generatedItinerary.travelMood)}`}
                      onClick={() => setIsExplorerOpen(false)}
                      className="text-xs font-mono uppercase tracking-wider px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-[#FF9FC7]/40 text-[#FFD1E3]"
                    >
                      Request Quote →
                    </Link>
                    <button
                      type="button"
                      onClick={() => setModalTab("trips")}
                      className="text-xs font-mono uppercase tracking-wider px-4 py-2 rounded-full bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-[#FFFDFE]"
                    >
                      View Cart ({trips.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsExplorerOpen(false)}
                      className="btn-tripora-cta !py-2 !px-5 !text-xs"
                    >
                      Done
                    </button>
                  </div>
                </div>
              </div>
            )}

            {modalTab === "saved" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-mono text-[#E8CBD8]">
                  <span>Saved Destinations ({favorites.length})</span>
                  <span className="text-[#FF9FC7]">
                    {storageMode === "supabase" ? "Cloud Synced" : "Local Storage"}
                  </span>
                </div>

                {favorites.length === 0 ? (
                  <div className="p-6 rounded-xl bg-white/[0.03] border border-white/10 text-center space-y-2">
                    <p className="text-sm text-[#FFFDFE]">No saved destinations yet.</p>
                    <p className="text-xs text-[#E8CBD8]/80">
                      Tap the heart or bookmark icon on any destination card to save it here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                    {favorites.map((fav) => {
                      const dest = fav.destination;
                      const favImg = resolveDestinationImage(
                        fav.destination_id,
                        dest?.image || dest?.image_url
                      );
                      return (
                        <div
                          key={fav.destination_id}
                          className="p-3 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="relative w-11 h-11 rounded-lg overflow-hidden border border-white/15 flex-shrink-0 bg-black/30">
                              <Image
                                src={favImg}
                                alt={dest?.name || fav.destination_id}
                                fill
                                sizes="48px"
                                loading="lazy"
                                className="object-cover"
                              />
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-semibold text-sm text-[#FFFDFE] truncate">
                                {dest?.name || fav.destination_id}
                              </h4>
                              <p className="text-[11px] font-mono text-[#FF9FC7] truncate">
                                {dest?.region || "Saved Destination"} • {dest?.season || "Curated"}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0">
                            {dest && (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveDestination(dest);
                                  setGeneratedItinerary(null);
                                  setModalTab("discover");
                                }}
                                className="text-[11px] font-mono uppercase px-3 py-1.5 rounded-full bg-[#FF9FC7]/20 border border-[#FF9FC7]/50 text-[#FFFDFE] hover:bg-[#FF9FC7]/30"
                              >
                                Plan
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void toggleFavorite(fav.destination_id)}
                              className="text-[11px] font-mono uppercase px-3 py-1.5 rounded-full bg-white/5 border border-white/15 text-[#E8CBD8] hover:text-white"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setModalTab("discover")}
                    className="text-xs uppercase tracking-wider font-semibold text-[#E8CBD8] hover:text-[#FFFDFE]"
                  >
                    ← Back to Discovery
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsExplorerOpen(false)}
                    className="btn-tripora-cta !py-2 !px-5 !text-xs"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}

            {modalTab === "trips" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs font-mono text-[#E8CBD8]">
                  <span>Saved Trip Plans in Cart ({trips.length})</span>
                  <span className="text-[#FF9FC7]">
                    {storageMode === "supabase" ? "Cloud Synced" : "Local Storage"}
                  </span>
                </div>

                {trips.length === 0 ? (
                  <div className="p-6 rounded-xl bg-white/[0.03] border border-white/10 text-center space-y-2">
                    <p className="text-sm text-[#FFFDFE]">Your Cart is empty.</p>
                    <p className="text-xs text-[#E8CBD8]/80">
                      Pick a place and click Create Trip Plan to save your first trip to Cart.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[300px] overflow-y-auto custom-scrollbar pr-1">
                    {trips.map((trip) => {
                      const isExpanded = expandedTripId === trip.id;
                      return (
                        <div
                          key={trip.id}
                          className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <h4 className="font-semibold text-sm text-[#FFFDFE] truncate">
                                {trip.itinerary?.title || trip.destination?.name || trip.destination_id}
                              </h4>
                              <p className="text-[11px] font-mono text-[#FF9FC7] truncate">
                                Mood: {trip.travel_mood}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTripId(isExpanded ? null : trip.id)
                                }
                                className="text-[11px] font-mono uppercase px-2.5 py-1 rounded-full bg-white/5 border border-white/15 text-[#E8CBD8] hover:text-white"
                              >
                                {isExpanded ? "Hide" : "View"}
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteTrip(trip.id)}
                                className="text-[11px] font-mono uppercase px-2.5 py-1 rounded-full bg-[#FF6FAE]/15 border border-[#FF6FAE]/40 text-[#FFD1E3] hover:bg-[#FF6FAE]/30"
                              >
                                Delete
                              </button>
                            </div>
                          </div>

                          {isExpanded && trip.itinerary?.days && (
                            <div className="pt-2.5 border-t border-white/10 space-y-2.5">
                              {trip.itinerary.days.map((day) => (
                                <ItineraryDayCard
                                  key={day.day}
                                  destinationId={trip.destination_id}
                                  destinationName={trip.destination?.name || trip.destination_id}
                                  day={day}
                                  compact
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setModalTab("discover")}
                    className="text-xs uppercase tracking-wider font-semibold text-[#E8CBD8] hover:text-[#FFFDFE]"
                  >
                    ← Plan New Trip
                  </button>
                  <Link
                    href="/trips"
                    onClick={() => setIsExplorerOpen(false)}
                    className="btn-tripora-cta !py-2 !px-5 !text-xs"
                  >
                    Open Cart →
                  </Link>
                </div>
              </div>
            )}

          </div>
        </div>
      )}

    {/* ========================================================================= */}
    {/* SECTION 1: TRIPORA INFINITE DESTINATION MARQUEE (Two Seamless Rows)       */}
    {/* ========================================================================= */}
    <section id="destinations" className="relative z-30 w-full pt-6 sm:pt-8 pb-10 sm:pb-14 bg-[#09080B] border-t border-white/[0.06] overflow-hidden">
      {/* Subtle atmospheric pink/lavender glow (radial gradient, zero blur pass) */}
      <div className="absolute top-1/2 left-1/4 -translate-y-1/2 w-[550px] h-[550px] bg-[radial-gradient(circle,rgba(255,159,199,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="absolute top-1/2 right-1/4 -translate-y-1/2 w-[500px] h-[500px] bg-[radial-gradient(circle,rgba(217,199,242,0.06)_0%,transparent_70%)] rounded-full pointer-events-none" />

      {/* Minimal Editorial Badge */}
      <div className="relative max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 text-center mb-5 sm:mb-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-[10px] sm:text-[11px] font-mono tracking-widest text-[#FF9FC7] uppercase shadow-[0_0_20px_rgba(255,159,199,0.12)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE] animate-ping" />
          <span>
            {isOwnerMode
              ? "LIVE INVENTORY & MANAGEMENT ✦ OWNER PORTAL"
              : "CURATED DESTINATIONS ✦ GLOBAL EXPEDITIONS"}
          </span>
        </div>
      </div>

      {/* Marquee Rows with Edge Fade Mask */}
      <div className="relative w-full overflow-hidden marquee-mask marquee-container space-y-3.5 sm:space-y-4">
        {/* Row 1: Right -> Left (continuous marquee-left) */}
        {isOwnerMode ? (
          <div className="animate-marquee-left flex items-center gap-4 sm:gap-6 pr-4 sm:pr-6">
            {(() => {
              const destItems =
                ownerOverview?.destinationsOverview &&
                ownerOverview.destinationsOverview.length > 0
                  ? ownerOverview.destinationsOverview.map((d) => ({
                      name: d.name.toUpperCase(),
                      region: d.region.toUpperCase(),
                      mark: d.is_published ? "✦" : "•",
                    }))
                  : TRIPORA_DESTINATIONS_ROW_1;
              return [...destItems, ...destItems].map((dest, index) => (
                <Link
                  key={`owner-dest1-${index}`}
                  href="/owner/destinations"
                  className="flex-shrink-0 flex items-center gap-3.5 px-6 py-3 rounded-full bg-[#140D17]/92 hover:bg-[#201323] border border-white/[0.08] hover:border-[#FF9FC7]/40 shadow-[0_4px_20px_rgba(0,0,0,0.35)] transition-colors duration-300 group cursor-pointer"
                >
                  <span className="font-display font-bold text-xs sm:text-sm tracking-[0.22em] uppercase text-[#FFFDFE] group-hover:text-[#FFD1E3] transition-colors whitespace-nowrap">
                    {dest.name}
                  </span>
                  <span className="text-[10px] font-mono tracking-widest uppercase text-[#FF9FC7]/75 whitespace-nowrap">
                    {dest.region}
                  </span>
                  <span className="text-xs text-[#FF6FAE] group-hover:scale-125 transition-transform">
                    {dest.mark}
                  </span>
                </Link>
              ));
            })()}
          </div>
        ) : (
          <div className="animate-marquee-left flex items-center gap-4 sm:gap-6 pr-4 sm:pr-6">
            {[...TRIPORA_DESTINATIONS_ROW_1, ...TRIPORA_DESTINATIONS_ROW_1].map((dest, index) => (
              <button
                type="button"
                key={`dest1-${index}`}
                onClick={() => handleOpenDiscoveryModal(dest.name)}
                className="flex-shrink-0 flex items-center gap-3.5 px-6 py-3 rounded-full bg-[#140D17]/92 hover:bg-[#201323] border border-white/[0.08] hover:border-[#FF9FC7]/40 shadow-[0_4px_20px_rgba(0,0,0,0.35)] transition-colors duration-300 group cursor-pointer"
              >
                <span className="font-display font-bold text-xs sm:text-sm tracking-[0.22em] uppercase text-[#FFFDFE] group-hover:text-[#FFD1E3] transition-colors whitespace-nowrap">
                  {dest.name}
                </span>
                <span className="text-[10px] font-mono tracking-widest uppercase text-[#FF9FC7]/75 whitespace-nowrap">
                  {dest.region}
                </span>
                <span className="text-xs text-[#FF6FAE] group-hover:scale-125 transition-transform">
                  {dest.mark}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Row 2: Left -> Right (continuous marquee-right) */}
        {isOwnerMode ? (
          <div className="animate-marquee-right flex items-center gap-4 sm:gap-6 pr-4 sm:pr-6">
            {[...OWNER_MANAGEMENT_MARQUEE, ...OWNER_MANAGEMENT_MARQUEE].map((item, index) => (
              <Link
                key={`owner-nav2-${index}`}
                href={item.href}
                className="flex-shrink-0 flex items-center gap-3.5 px-6 py-3 rounded-full bg-[#140D17]/92 hover:bg-[#201323] border border-white/[0.08] hover:border-[#FF9FC7]/40 shadow-[0_4px_20px_rgba(0,0,0,0.35)] transition-colors duration-300 group cursor-pointer"
              >
                <span className="font-display font-bold text-xs sm:text-sm tracking-[0.22em] uppercase text-[#FFFDFE] group-hover:text-[#FFD1E3] transition-colors whitespace-nowrap">
                  {item.name}
                </span>
                <span className="text-[10px] font-mono tracking-widest uppercase text-[#D9C7F2]/75 whitespace-nowrap">
                  {item.region}
                </span>
                <span className="text-xs text-[#FF6FAE] group-hover:scale-125 transition-transform">
                  {item.mark}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="animate-marquee-right flex items-center gap-4 sm:gap-6 pr-4 sm:pr-6">
            {[...TRIPORA_DESTINATIONS_ROW_2, ...TRIPORA_DESTINATIONS_ROW_2].map((dest, index) => (
              <button
                type="button"
                key={`dest2-${index}`}
                onClick={() => handleOpenDiscoveryModal(dest.name)}
                className="flex-shrink-0 flex items-center gap-3.5 px-6 py-3 rounded-full bg-[#140D17]/92 hover:bg-[#201323] border border-white/[0.08] hover:border-[#FF9FC7]/40 shadow-[0_4px_20px_rgba(0,0,0,0.35)] transition-colors duration-300 group cursor-pointer"
              >
                <span className="font-display font-bold text-xs sm:text-sm tracking-[0.22em] uppercase text-[#FFFDFE] group-hover:text-[#FFD1E3] transition-colors whitespace-nowrap">
                  {dest.name}
                </span>
                <span className="text-[10px] font-mono tracking-widest uppercase text-[#D9C7F2]/75 whitespace-nowrap">
                  {dest.region}
                </span>
                <span className="text-xs text-[#FF6FAE] group-hover:scale-125 transition-transform">
                  {dest.mark}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>

    {/* ========================================================================= */}
    {/* SECTION 2: TRIPORA BENTO TRAVEL GRID (Exact Structural Layout Reference)  */}
    {/* ========================================================================= */}
    <section id="experiences" className="relative z-30 w-full py-20 sm:py-28 bg-[#09080B] text-[#FFFDFE] overflow-hidden">
      {/* Subtle atmospheric glow background matching Tripora (radial gradients, zero blur pass) */}
      <div className="absolute top-1/4 left-1/10 w-[600px] h-[600px] bg-[radial-gradient(circle,rgba(255,159,199,0.07)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="absolute bottom-1/4 right-1/10 w-[650px] h-[650px] bg-[radial-gradient(circle,rgba(217,199,242,0.07)_0%,transparent_70%)] rounded-full pointer-events-none" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-[radial-gradient(circle,rgba(255,111,174,0.05)_0%,transparent_70%)] rounded-full pointer-events-none" />

      <div className="relative max-w-7xl mx-auto px-6 sm:px-10 lg:px-12">
        {/* Editorial Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12 sm:mb-16">
          <div>
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/[0.04] border border-white/10 text-[11px] font-mono tracking-widest text-[#FF9FC7] uppercase mb-4 shadow-[0_0_20px_rgba(255,159,199,0.12)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#FFD1E3]" />
              <span>
                {isOwnerMode
                  ? "OWNER COMMAND ARCHITECTURE ✦ LIVE DATABASE"
                  : "EXPEDITION ARCHITECTURE ✦ TRIPORA DISCOVERY"}
              </span>
            </div>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl text-[#FFFDFE] tracking-tight max-w-xl">
              {isOwnerMode
                ? "Database Overview. Revenue & Operations."
                : "Cinematic Journeys. Intelligently Curated."}
            </h2>
          </div>
          {isOwnerMode ? (
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/owner/packages/new"
                className="px-4 py-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase tracking-wider text-[#FFD1E3]"
              >
                + New Package
              </Link>
              <Link href="/owner/bookings" className="btn-tripora-cta !py-2.5 !px-5 !text-xs">
                Manage Bookings →
              </Link>
            </div>
          ) : (
            <p className="text-sm sm:text-base text-[#E8CBD8]/70 max-w-md font-light leading-relaxed">
              Autonomous itineraries, seasonal atmospheric timing, and authentic local sanctuaries orchestrated into unforgettable travel experiences.
            </p>
          )}
        </div>

        {/* Owner Loading / Error Banner */}
        {isOwnerMode && ownerError && (
          <div className="mb-8 bento-card-glass p-5 border-[#FF6FAE]/45 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs font-mono text-[#FFD1E3]">{ownerError}</p>
            <button
              type="button"
              onClick={() => void loadOwnerOverview()}
              className="px-4 py-2 rounded-full bg-[#FF6FAE]/25 border border-[#FF6FAE]/50 text-xs font-mono uppercase text-[#FFFDFE] cursor-pointer"
            >
              Retry Database Sync
            </button>
          </div>
        )}

        {/* 9-Card Asymmetric Bento Grid matching exact reference layout */}
        {isOwnerMode ? (
          (() => {
            const m = ownerOverview?.metrics;
            const totalBookings = m?.totalBookings ?? 0;
            const confirmedBookings = m?.confirmedBookings ?? 0;
            const pendingBookings = m?.pendingBookings ?? 0;
            const confirmPct =
              totalBookings > 0 ? Math.round((confirmedBookings / totalBookings) * 100) : 0;
            const ringOffset = 251.2 - (251.2 * confirmPct) / 100;

            return (
              <div className="space-y-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
                  {/* COLUMN 1: LEFT COLUMN (Cards 1 & 2) */}
                  <div className="lg:col-span-3 flex flex-col gap-5 sm:gap-6">
                    {/* Card 1: Bookings Status Gauge */}
                    <Link
                      href="/owner/bookings"
                      className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[370px] sm:h-[390px] hover:border-[#FF9FC7]/45"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display font-bold text-sm tracking-wide text-[#FFFDFE]">
                          BOOKINGS STATUS
                        </span>
                        <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#FF6FAE]/15 border border-[#FF6FAE]/30 text-[10px] font-mono text-[#FFD1E3]">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE] animate-pulse" />
                          {ownerLoading ? "SYNC" : `${pendingBookings} PENDING`}
                        </span>
                      </div>

                      <div className="flex flex-col items-center justify-center my-auto py-2">
                        <div className="relative w-32 h-32 flex items-center justify-center">
                          <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                            <circle
                              cx="50"
                              cy="50"
                              r="40"
                              fill="transparent"
                              stroke="rgba(255, 209, 227, 0.12)"
                              strokeWidth="8"
                            />
                            <circle
                              cx="50"
                              cy="50"
                              r="40"
                              fill="transparent"
                              stroke="#FF6FAE"
                              strokeWidth="8"
                              strokeDasharray="251.2"
                              strokeDashoffset={ownerLoading ? "125.6" : String(ringOffset)}
                              strokeLinecap="round"
                            />
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="font-display font-extrabold text-2xl text-[#FFFDFE] leading-tight">
                              {ownerLoading ? "—" : `${confirmPct}%`}
                            </span>
                            <span className="text-[10px] uppercase font-mono tracking-wider text-[#FFD1E3]/80">
                              confirmed
                            </span>
                          </div>
                        </div>
                      </div>

                      <div>
                        <div
                          className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight"
                          data-testid="owner-metric-total-bookings"
                        >
                          {ownerLoading ? "—" : totalBookings}
                        </div>
                        <div className="text-xs text-[#E8CBD8]/75 font-medium mt-1">
                          Total Reservations ({confirmedBookings} Confirmed)
                        </div>
                      </div>
                    </Link>

                    {/* Card 2: Destination Management (Dual Capsules) */}
                    <Link
                      href="/owner/destinations"
                      className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[370px] sm:h-[390px] hover:border-[#FF9FC7]/45"
                    >
                      <div>
                        <h3 className="font-display font-bold text-lg sm:text-xl text-[#FFFDFE] tracking-tight leading-snug">
                          Destinations ({ownerLoading ? "—" : m?.totalDestinations ?? 0})
                        </h3>
                        <p className="text-[11px] text-[#E8CBD8]/70 mt-1">
                          {ownerLoading
                            ? "Loading destination catalog..."
                            : `${m?.activeDestinations ?? 0} live published • Manage visibility & media.`}
                        </p>
                      </div>

                      <div className="relative w-full h-[195px] flex items-center justify-center gap-3 mt-3">
                        <div className="relative flex-1 h-full rounded-[22px] overflow-hidden border border-white/15 shadow-inner group">
                          <Image
                            src="/tripora-culture.jpg"
                            alt="Destination inventory preview left"
                            fill
                            sizes="(max-width: 1024px) 45vw, 160px"
                            className="object-cover object-left group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/90 via-transparent to-transparent" />
                          <span className="absolute bottom-2.5 left-2.5 text-[9px] font-mono tracking-wider uppercase text-[#FFD1E3]">
                            PUBLISHED ({ownerLoading ? "—" : m?.activeDestinations ?? 0})
                          </span>
                        </div>

                        <div className="relative flex-1 h-full rounded-[22px] overflow-hidden border border-white/15 shadow-inner group">
                          <Image
                            src="/tripora-culture.jpg"
                            alt="Destination management right"
                            fill
                            sizes="(max-width: 1024px) 45vw, 160px"
                            className="object-cover object-right group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/90 via-transparent to-transparent" />
                          <span className="absolute bottom-2.5 left-2.5 text-[9px] font-mono tracking-wider uppercase text-[#FFD1E3]">
                            MANAGE →
                          </span>
                        </div>

                        <div className="absolute -bottom-2 -left-1 w-7 h-7 rounded-full border border-white/20 bg-[#FF6FAE] flex items-center justify-center text-[10px] font-bold text-[#351D32] shadow-md">
                          ✦
                        </div>
                      </div>
                    </Link>
                  </div>

                  {/* COLUMN 2: CENTER COLUMN (Cards 3, 4, 5, 6, 7) */}
                  <div className="lg:col-span-6 flex flex-col gap-5 sm:gap-6">
                    {/* Top Sub-Row: Cards 3 & 4 */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
                      {/* Card 3: Total Customers */}
                      <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[155px]">
                        <div className="flex items-center justify-between">
                          <span
                            className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight"
                            data-testid="owner-metric-total-customers"
                          >
                            {ownerLoading ? "—" : m?.totalCustomers ?? 0}
                          </span>
                          <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-[#FF6FAE] text-base">
                            ♥
                          </span>
                        </div>
                        <div className="text-xs sm:text-sm font-semibold text-[#E8CBD8]/80">
                          Registered Customer Profiles
                        </div>
                      </div>

                      {/* Card 4: Active Packages */}
                      <Link
                        href="/owner/packages"
                        className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[155px] hover:border-[#FF9FC7]/45"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs sm:text-sm font-mono tracking-wider uppercase text-[#E8CBD8]/70">
                            ACTIVE PACKAGES
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#FF6FAE]/20 border border-[#FF6FAE]/40 text-[#FFD1E3] text-[11px] font-bold">
                            {ownerLoading ? "…" : `${m?.totalPackages ?? 0} Total`}
                          </span>
                        </div>
                        <div
                          className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight"
                          data-testid="owner-metric-active-packages"
                        >
                          {ownerLoading ? "—" : m?.activePackages ?? 0}
                        </div>
                      </Link>
                    </div>

                    {/* Card 5: Centerpiece Hero Card with Kyoto Sakura & Live Revenue Widgets */}
                    <div className="bento-card bento-card-glass-glow relative h-[390px] sm:h-[430px] lg:h-[440px] overflow-hidden group">
                      <Image
                        src="/tripora-kyoto.jpg"
                        alt="Tripora owner revenue and booking command overview"
                        fill
                        loading="lazy"
                        sizes="(max-width: 1024px) 100vw, 50vw"
                        className="object-cover object-center filter brightness-[1.02] contrast-[1.03] group-hover:scale-105 transition-transform duration-700"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/92 via-[#09080B]/40 to-transparent pointer-events-none" />

                      {/* Bottom Editorial Content */}
                      <div className="absolute bottom-6 left-6 z-10 max-w-[75%]">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.12] backdrop-blur-md border border-white/20 text-[10px] font-mono tracking-wider uppercase text-[#FFD1E3] mb-2">
                          <span>VERIFIED REAL REVENUE</span>
                          <span>✦</span>
                          <span>DEMO SEPARATED</span>
                        </div>
                        <h3 className="font-display font-black text-3xl sm:text-4xl md:text-5xl text-[#FFFDFE] tracking-tight">
                          {ownerLoading ? "—" : formatINR(m?.realRevenueInr || 0)}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#FFE8F1] italic font-light mt-1 text-shadow-sm">
                          Excludes {ownerLoading ? "—" : m?.demoTransactionsCount ?? 0} simulated demo transactions ({ownerLoading ? "—" : formatINR(m?.demoVolumeInr || 0)}).
                        </p>
                      </div>

                      {/* Floating Widget 1: Top Right (Booking Mix) */}
                      <div className="absolute top-5 right-5 bg-[#140D17]/85 backdrop-blur-md rounded-2xl p-3 sm:p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.5)] border border-white/15 z-10 w-36 sm:w-44">
                        <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[#FFD1E3] mb-2">
                          <span>BOOKING MIX</span>
                          <span className="text-[#FF9FC7]">{ownerLoading ? "…" : totalBookings}</span>
                        </div>
                        <div className="flex items-end justify-between h-9 sm:h-11 gap-1.5 px-1">
                          <div
                            className="w-2.5 bg-[#FFD1E3]/60 rounded-t-sm"
                            style={{ height: `${Math.max(20, Math.min(100, (confirmedBookings + 1) * 18))}%` }}
                            title="Confirmed"
                          />
                          <div
                            className="w-2.5 bg-[#FF9FC7]/75 rounded-t-sm"
                            style={{ height: `${Math.max(20, Math.min(100, (pendingBookings + 1) * 18))}%` }}
                            title="Pending"
                          />
                          <div
                            className="w-2.5 bg-[#FF6FAE] rounded-t-sm"
                            style={{ height: `${Math.max(20, Math.min(100, ((m?.paymentsVerified ?? 0) + 1) * 18))}%` }}
                            title="Verified"
                          />
                          <div
                            className="w-2.5 bg-[#16B8B0]/85 rounded-t-sm"
                            style={{ height: `${Math.max(20, Math.min(100, ((m?.demoTransactionsCount ?? 0) + 1) * 14))}%` }}
                            title="Demo"
                          />
                          <div
                            className="w-2.5 bg-[#D9C7F2]/60 rounded-t-sm"
                            style={{ height: `${Math.max(20, Math.min(100, ((m?.customTripRequests ?? 0) + 1) * 16))}%` }}
                            title="Quotes"
                          />
                        </div>
                      </div>

                      {/* Floating Widget 2: Mid Left (Verified Payments) */}
                      <div className="absolute top-1/2 -translate-y-12 left-5 bg-[#140D17]/85 backdrop-blur-md rounded-2xl p-3 sm:p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.5)] border border-white/15 z-10">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="w-6 h-6 rounded-full bg-[#FF6FAE] flex items-center justify-center text-[#351D32] text-[10px] font-bold">
                            ✦
                          </span>
                          <div>
                            <div className="font-display font-extrabold text-xs sm:text-sm text-[#FFFDFE]">
                              {ownerLoading ? "—" : m?.paymentsVerified ?? 0}
                            </div>
                            <div className="text-[9px] text-[#E8CBD8]/70 font-mono">
                              Verified Settled
                            </div>
                          </div>
                        </div>
                        <svg className="w-24 h-5 stroke-[#FF6FAE] fill-none stroke-[2]" viewBox="0 0 100 20">
                          <path d="M0,15 Q25,5 50,12 T100,6" />
                        </svg>
                      </div>

                      {/* Floating Widget 3: Bottom Right (Demo Ledger Counter) */}
                      <a
                        href="#demo-transactions-section"
                        className="absolute bottom-5 right-5 bg-[#140D17]/85 backdrop-blur-md rounded-2xl p-3 sm:p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.5)] border border-[#16B8B0]/40 z-10 hidden sm:block hover:border-[#16B8B0]"
                      >
                        <div className="flex items-center gap-2 mb-0.5">
                          <span className="text-[#16B8B0] text-xs">●</span>
                          <span className="font-display font-bold text-xs sm:text-sm text-[#FFFDFE]">
                            {ownerLoading ? "—" : m?.demoTransactionsCount ?? 0}
                          </span>
                        </div>
                        <div className="text-[9px] text-[#7EEAE4] font-medium">Demo Simulator</div>
                        <div className="text-[9px] font-bold text-[#FFD1E3] mt-0.5 font-mono">
                          {ownerLoading ? "—" : formatINR(m?.demoVolumeInr || 0)}
                        </div>
                      </a>
                    </div>

                    {/* Bottom Sub-Row: Cards 6 & 7 */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 sm:gap-6">
                      {/* Card 6: Revenue vs Demo Separation */}
                      <div className="sm:col-span-5 bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[170px]">
                        <div>
                          <div className="font-display font-bold text-base text-[#FFFDFE]">
                            PAYMENT LEDGERS
                          </div>
                          <div className="text-xs text-[#7EEAE4] font-mono mt-0.5">
                            Demo: {ownerLoading ? "—" : formatINR(m?.demoVolumeInr || 0)}
                          </div>
                          <div className="text-[11px] text-[#FFD1E3]/80 font-mono mt-0.5">
                            Pending Payments: {ownerLoading ? "—" : m?.pendingPayments ?? 0}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <div className="w-7 h-6 rounded-md bg-[#09080B] border border-white/20 shadow-sm" title="Real Ledger" />
                          <div className="w-7 h-6 rounded-md bg-[#351D32] border border-white/20 shadow-sm" title="Escrow" />
                          <div className="w-7 h-6 rounded-md bg-[#FF6FAE] shadow-sm" title="Verified" />
                          <div className="w-7 h-6 rounded-md bg-[#16B8B0] shadow-sm" title="Demo Simulator Isolated" />
                        </div>
                      </div>

                      {/* Card 7: Package Management Quick Shortcut */}
                      <Link
                        href="/owner/packages"
                        className="sm:col-span-7 bento-card bento-card-glass p-6 sm:p-7 flex items-center justify-between h-[170px] relative overflow-hidden group hover:border-[#FF9FC7]/45"
                      >
                        <div className="max-w-[62%] z-10">
                          <h4 className="font-display font-bold text-sm sm:text-base text-[#FFFDFE] leading-snug tracking-tight">
                            PACKAGE &amp; INVENTORY CONTROL
                          </h4>
                          <p className="text-xs text-[#E8CBD8]/75 font-light mt-1.5 leading-relaxed">
                            Create, price, and publish curated travel packages &amp; departures →
                          </p>
                        </div>
                        <div className="relative w-28 sm:w-32 h-28 sm:h-32 -mr-3 sm:-mr-1 flex-shrink-0 rounded-2xl overflow-hidden border border-white/15">
                          <Image
                            src="/tripora-paris.jpg"
                            alt="Manage Tripora packages"
                            fill
                            sizes="128px"
                            className="object-cover group-hover:scale-105 transition-transform duration-500"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/60 via-transparent to-transparent" />
                        </div>
                      </Link>
                    </div>
                  </div>

                  {/* COLUMN 3: RIGHT COLUMN (Cards 8 & 9) */}
                  <div className="lg:col-span-3 flex flex-col gap-5 sm:gap-6">
                    {/* Card 8: Custom Trip Requests */}
                    <Link
                      href="/owner/custom-trips"
                      className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[480px] sm:h-[510px] lg:h-[520px] relative overflow-hidden group hover:border-[#FF9FC7]/45"
                    >
                      <div>
                        <h3 className="font-display font-bold text-base sm:text-lg text-[#FFFDFE] tracking-tight leading-snug">
                          Custom Trip Requests &amp; Quotations
                        </h3>

                        <div className="flex items-center -space-x-2 mt-4">
                          {["/preset-crystal.jpg", "/travel-poster.jpg", "/preset-cyberpunk.jpg"].map((src, i) => (
                            <div key={i} className="relative w-8 h-8 rounded-full border-2 border-[#150B17] overflow-hidden">
                              <Image src={src} alt="Quotation desk" fill sizes="32px" className="object-cover" />
                            </div>
                          ))}
                          <div className="w-8 h-8 rounded-full border-2 border-[#150B17] bg-[#351D32] text-[10px] font-bold text-[#FFD1E3] flex items-center justify-center">
                            +{ownerLoading ? "0" : m?.customTripRequests ?? 0}
                          </div>
                        </div>
                      </div>

                      <div className="my-2">
                        <div className="text-[10px] uppercase font-mono tracking-wider text-[#FF9FC7]">
                          PENDING CUSTOM QUOTES
                        </div>
                        <div className="flex items-baseline gap-3 mt-0.5">
                          <span
                            className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight"
                            data-testid="owner-metric-pending-custom"
                          >
                            {ownerLoading ? "—" : m?.pendingCustomRequests ?? 0}
                          </span>
                          <span className="text-xs font-bold text-[#FF6FAE]">
                            of {ownerLoading ? "—" : m?.customTripRequests ?? 0} total
                          </span>
                        </div>
                      </div>

                      <div className="relative w-full h-40 sm:h-44 rounded-2xl overflow-hidden border border-white/15 shadow-inner">
                        <Image
                          src="/tripora-swiss.jpg"
                          alt="Open custom trip quotation builder"
                          fill
                          sizes="(max-width: 1024px) 100vw, 320px"
                          className="object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/80 via-transparent to-transparent" />
                        <span className="absolute bottom-2.5 left-2.5 text-[9px] font-mono tracking-wider uppercase text-[#FFD1E3]">
                          BUILD QUOTATIONS →
                        </span>
                      </div>
                    </Link>

                    {/* Card 9: TRIPORA Owner Management Emblem */}
                    <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col items-center justify-center text-center h-[230px] sm:h-[250px] lg:h-[260px]">
                      <div className="relative w-14 h-14 mb-2.5">
                        <svg className="w-full h-full text-[#FF9FC7]" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="5">
                          <circle cx="50" cy="35" r="22" strokeOpacity="0.85" />
                          <circle cx="35" cy="65" r="22" strokeOpacity="0.85" />
                          <circle cx="65" cy="65" r="22" strokeOpacity="0.85" />
                        </svg>
                      </div>
                      <div className="font-display font-black text-xl tracking-[0.22em] text-[#FFFDFE] uppercase">
                        OWNER DESK
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-2 mt-3">
                        <Link
                          href="/owner/bookings"
                          className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-[#FF6FAE]/25 border border-white/15 text-[10px] font-mono uppercase text-[#FFD1E3]"
                        >
                          Bookings
                        </Link>
                        <Link
                          href="/owner/packages"
                          className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-[#FF6FAE]/25 border border-white/15 text-[10px] font-mono uppercase text-[#FFD1E3]"
                        >
                          Packages
                        </Link>
                        <Link
                          href="/owner/destinations"
                          className="px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-[#FF6FAE]/25 border border-white/15 text-[10px] font-mono uppercase text-[#FFD1E3]"
                        >
                          Destinations
                        </Link>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Recent Bookings, Custom Requests & Demo Simulator Ledger */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pt-4">
                  <section className="lg:col-span-7 bento-card-glass p-6 space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-white/10">
                      <h3 className="font-display font-bold text-xl text-[#FFFDFE]">
                        Recent Bookings
                      </h3>
                      <Link
                        href="/owner/bookings"
                        className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
                      >
                        Manage All →
                      </Link>
                    </div>

                    {ownerLoading ? (
                      <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
                        Loading recent bookings from database...
                      </p>
                    ) : !ownerOverview || ownerOverview.recentBookings.length === 0 ? (
                      <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
                        No bookings recorded yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {ownerOverview.recentBookings.map((b) => (
                          <Link
                            key={b.id}
                            href={`/owner/bookings/${encodeURIComponent(b.id)}`}
                            className="block p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-[#FF9FC7]/40 transition-all"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <span className="text-xs font-mono font-bold text-[#FF9FC7]">
                                  {b.booking_reference}
                                </span>
                                <span className="text-xs text-[#E8CBD8]/75 ml-2">
                                  • {b.primary_contact.fullName} ({b.traveller_count} guests)
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] font-mono uppercase px-2.5 py-0.5 rounded-full bg-[#FF9FC7]/15 border border-[#FF9FC7]/35 text-[#FFD1E3]">
                                  {formatBookingStatusLabel(b.booking_status)}
                                </span>
                                <span className="text-xs font-mono font-semibold text-[#FFFDFE]">
                                  {formatINR(b.total_amount)}
                                </span>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[11px] text-[#E8CBD8]/75">
                              <span>
                                {b.destination_name} — {b.trip_title}
                              </span>
                              <span className="font-mono">
                                {formatPaymentStatusLabel(b.payment_status)}
                              </span>
                            </div>
                          </Link>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="lg:col-span-5 bento-card-glass p-6 space-y-4">
                    <div className="flex items-center justify-between pb-3 border-b border-white/10">
                      <h3 className="font-display font-bold text-xl text-[#FFFDFE]">
                        Custom Trip Requests
                      </h3>
                      <Link
                        href="/owner/custom-trips"
                        className="text-xs font-mono uppercase tracking-wider text-[#FF9FC7] hover:text-[#FFD1E3]"
                      >
                        Review Quotes →
                      </Link>
                    </div>

                    {ownerLoading ? (
                      <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
                        Loading custom requests...
                      </p>
                    ) : !ownerOverview || ownerOverview.recentCustomRequests.length === 0 ? (
                      <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
                        No custom trip requests yet.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {ownerOverview.recentCustomRequests.map((req) => (
                          <Link
                            key={req.id}
                            href="/owner/custom-trips"
                            className="block p-4 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-all"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7]">
                                {req.destination_name}
                              </span>
                              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/15 text-[#FFD1E3]">
                                {req.status.replace(/_/g, " ")}
                              </span>
                            </div>
                            <h4 className="font-semibold text-sm text-[#FFFDFE] mt-1">
                              {req.title}
                            </h4>
                            <p className="text-[11px] font-mono text-[#E8CBD8]/75 mt-1">
                              {req.preferred_start_date} • {req.travelers_count} guests
                            </p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </section>
                </div>

                {/* Separate Demo Payment Transactions Ledger */}
                <section
                  id="demo-transactions-section"
                  data-testid="owner-demo-transactions-section"
                  className="bento-card-glass p-6 space-y-4 border-[#16B8B0]/35"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-[#7EEAE4] block">
                        DEMO PAYMENT GATEWAY LEDGER • EXCLUDED FROM REAL REVENUE
                      </span>
                      <h3 className="font-display font-bold text-xl text-[#FFFDFE] mt-0.5">
                        Demo Transactions ({ownerLoading ? "—" : m?.demoTransactionsCount ?? 0})
                      </h3>
                    </div>
                    <span className="px-3 py-1 rounded-full bg-[#16B8B0]/15 border border-[#16B8B0]/40 text-[11px] font-mono text-[#7EEAE4]">
                      Simulated Total: {ownerLoading ? "—" : formatINR(m?.demoVolumeInr || 0)}
                    </span>
                  </div>

                  {ownerLoading ? (
                    <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
                      Loading demo payment ledger...
                    </p>
                  ) : !ownerOverview || ownerOverview.recentDemoTransactions.length === 0 ? (
                    <p className="text-xs font-mono text-[#E8CBD8]/75 py-6 text-center">
                      No demo simulator transactions recorded yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-white/10 text-[10px] font-mono uppercase tracking-wider text-[#FF9FC7]">
                            <th className="py-3 px-3">Booking Ref</th>
                            <th className="py-3 px-3">Transaction Ref</th>
                            <th className="py-3 px-3">Method</th>
                            <th className="py-3 px-3">Amount</th>
                            <th className="py-3 px-3">Status</th>
                            <th className="py-3 px-3">Indicator</th>
                            <th className="py-3 px-3">Date</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 font-mono">
                          {ownerOverview.recentDemoTransactions.map((tx) => (
                            <tr key={tx.id} className="hover:bg-white/[0.04]">
                              <td className="py-3 px-3 text-[#FFD1E3] font-semibold whitespace-nowrap">
                                <Link
                                  href={`/owner/bookings/${encodeURIComponent(tx.booking_id)}`}
                                  className="hover:underline"
                                >
                                  {tx.booking_reference}
                                </Link>
                              </td>
                              <td className="py-3 px-3 text-[#FFFDFE] whitespace-nowrap">
                                {tx.order_id}
                              </td>
                              <td className="py-3 px-3 text-[#E8CBD8] whitespace-nowrap">
                                {formatPaymentMethodLabel(tx.payment_method)}
                              </td>
                              <td className="py-3 px-3 text-[#FFFDFE] font-bold whitespace-nowrap">
                                {formatINR(tx.amount_inr)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] uppercase border ${
                                    tx.status === "verified"
                                      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                                      : tx.status === "pending"
                                        ? "bg-amber-500/15 border-amber-300/40 text-amber-200"
                                        : "bg-rose-500/15 border-rose-400/40 text-rose-200"
                                  }`}
                                >
                                  {tx.failure_code === "USER_DROPPED" ? "USER_DROPPED" : tx.status}
                                </span>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-[#16B8B0]/15 border border-[#16B8B0]/40 text-[10px] text-[#7EEAE4]">
                                  DEMO PAYMENT
                                </span>
                              </td>
                              <td className="py-3 px-3 text-[#E8CBD8]/75 whitespace-nowrap">
                                {new Date(tx.paid_at || tx.created_at).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              </div>
            );
          })()
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6">
          {/* ================================================================= */}
          {/* COLUMN 1: LEFT COLUMN (Cards 1 & 2)                               */}
          {/* ================================================================= */}
          <div className="lg:col-span-3 flex flex-col gap-5 sm:gap-6">
            {/* Card 1: Top Left (Sakura Season / Peak Bloom Progress Gauge) */}
            <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[370px] sm:h-[390px]">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-sm tracking-wide text-[#FFFDFE]">
                  SAKURA SEASON
                </span>
                <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[#FF6FAE]/15 border border-[#FF6FAE]/30 text-[10px] font-mono text-[#FFD1E3]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FF6FAE] animate-pulse" />
                  SPRING
                </span>
              </div>

              {/* Circular Gauge Center */}
              <div className="flex flex-col items-center justify-center my-auto py-2">
                <div className="relative w-32 h-32 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="rgba(255, 209, 227, 0.12)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="transparent"
                      stroke="#FF6FAE"
                      strokeWidth="8"
                      strokeDasharray="251.2"
                      strokeDashoffset="30.1"
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display font-extrabold text-2xl text-[#FFFDFE] leading-tight">
                      88%
                    </span>
                    <span className="text-[10px] uppercase font-mono tracking-wider text-[#FFD1E3]/80">
                      peak bloom
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom Stat */}
              <div>
                <div className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight">
                  2.4K
                </div>
                <div className="text-xs text-[#E8CBD8]/75 font-medium mt-1">
                  Curated Expeditions in Bloom
                </div>
              </div>
            </div>

            {/* Card 2: Bottom Left (Immersive Cultural Encounters / Two Capsules) */}
            <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[370px] sm:h-[390px]">
              <div>
                <h3 className="font-display font-bold text-lg sm:text-xl text-[#FFFDFE] tracking-tight leading-snug">
                  Immersive Cultural Encounters
                </h3>
                <p className="text-[11px] text-[#E8CBD8]/70 mt-1">
                  Walking ancient lantern corridors and historic tea villas.
                </p>
              </div>

              {/* Two Vertical Rounded Capsules/Pills */}
              <div className="relative w-full h-[195px] flex items-center justify-center gap-3 mt-3">
                {/* Left Capsule Pill: Tea Villa */}
                <div className="relative flex-1 h-full rounded-[22px] overflow-hidden border border-white/15 shadow-inner group">
                  <Image
                    src="/tripora-culture.jpg"
                    alt="Traditional Kyoto tea house veranda with cherry blossoms"
                    fill
                    sizes="(max-width: 1024px) 45vw, 160px"
                    className="object-cover object-left group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/90 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-2.5 text-[9px] font-mono tracking-wider uppercase text-[#FFD1E3]">
                    TEA VILLA
                  </span>
                </div>

                {/* Right Capsule Pill: Bamboo Twilight */}
                <div className="relative flex-1 h-full rounded-[22px] overflow-hidden border border-white/15 shadow-inner group">
                  <Image
                    src="/tripora-culture.jpg"
                    alt="Lantern-lit Arashiyama bamboo forest corridor"
                    fill
                    sizes="(max-width: 1024px) 45vw, 160px"
                    className="object-cover object-right group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/90 via-transparent to-transparent" />
                  <span className="absolute bottom-2.5 left-2.5 text-[9px] font-mono tracking-wider uppercase text-[#FFD1E3]">
                    BAMBOO
                  </span>
                </div>

                {/* Floating mini compass badge */}
                <div className="absolute -bottom-2 -left-1 w-7 h-7 rounded-full border border-white/20 bg-[#FF6FAE] flex items-center justify-center text-[10px] font-bold text-[#351D32] shadow-md">
                  ✦
                </div>
              </div>
            </div>

          </div>

          {/* ================================================================= */}
          {/* COLUMN 2: CENTER COLUMN (Cards 3, 4, 5, 6, 7)                     */}
          {/* ================================================================= */}
          <div className="lg:col-span-6 flex flex-col gap-5 sm:gap-6">
            {/* Top Sub-Row: Cards 3 & 4 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 sm:gap-6">
              {/* Card 3: Top-Left Center (4.875M with Heart Icon) */}
              <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[155px]">
                <div className="flex items-center justify-between">
                  <span className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight">
                    4.875M
                  </span>
                  <span className="w-8 h-8 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-[#FF6FAE] text-base">
                    ♥
                  </span>
                </div>
                <div className="text-xs sm:text-sm font-semibold text-[#E8CBD8]/80">
                  Cinematic Journeys Explored
                </div>
              </div>

              {/* Card 4: Top-Right Center (Global Explorers 57K +18%) */}
              <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[155px]">
                <div className="flex items-center justify-between">
                  <span className="text-xs sm:text-sm font-mono tracking-wider uppercase text-[#E8CBD8]/70">
                    GLOBAL EXPLORERS
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF6FAE]/20 border border-[#FF6FAE]/40 text-[#FFD1E3] text-[11px] font-bold">
                    +18% Spring
                  </span>
                </div>
                <div className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight">
                  57K
                </div>
              </div>

            </div>

            {/* Card 5: Centerpiece Hero Card with Kyoto Sakura & Floating Widgets */}
            <div className="bento-card bento-card-glass-glow relative h-[390px] sm:h-[430px] lg:h-[440px] overflow-hidden group">
              <Image
                src="/tripora-kyoto.jpg"
                alt="Kyoto traditional street with cherry blossoms at twilight"
                fill
                loading="lazy"
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover object-center filter brightness-[1.02] contrast-[1.03] group-hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/90 via-[#09080B]/35 to-transparent pointer-events-none" />

              {/* Bottom Editorial Content */}
              <div className="absolute bottom-6 left-6 z-10 max-w-[70%]">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.12] backdrop-blur-md border border-white/20 text-[10px] font-mono tracking-wider uppercase text-[#FFD1E3] mb-2">
                  <span>FEATURED DESTINATION</span>
                  <span>✦</span>
                  <span>JAPAN</span>
                </div>
                <h3 className="font-display font-black text-3xl sm:text-4xl md:text-5xl text-[#FFFDFE] tracking-tight">
                  KYOTO
                </h3>
                <p className="text-xs sm:text-sm text-[#FFE8F1] italic font-light mt-1 text-shadow-sm">
                  &ldquo;Where tradition meets timeless beauty.&rdquo;
                </p>
              </div>

              {/* Floating Widget 1: Top Right (Bloom Forecast) */}
              <div className="absolute top-5 right-5 bg-[#140D17]/85 backdrop-blur-md rounded-2xl p-3 sm:p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.5)] border border-white/15 z-10 w-36 sm:w-44">
                <div className="flex items-center justify-between text-[10px] font-mono font-bold text-[#FFD1E3] mb-2">
                  <span>BLOOM FORECAST</span>
                  <span className="text-[#FF9FC7]">🌸</span>
                </div>
                <div className="flex items-end justify-between h-9 sm:h-11 gap-1.5 px-1">
                  <div className="w-2.5 bg-[#FFD1E3]/50 rounded-t-sm h-[35%]" title="Early" />
                  <div className="w-2.5 bg-[#FF9FC7]/75 rounded-t-sm h-[75%]" title="Mid" />
                  <div className="w-2.5 bg-[#FF6FAE] rounded-t-sm h-[95%]" title="Peak" />
                  <div className="w-2.5 bg-[#FF9FC7]/75 rounded-t-sm h-[80%]" title="Late" />
                  <div className="w-2.5 bg-[#D9C7F2]/60 rounded-t-sm h-[45%]" title="Twilight" />
                </div>
              </div>

              {/* Floating Widget 2: Mid Left (Daily Itineraries) */}
              <div className="absolute top-1/2 -translate-y-12 left-5 bg-[#140D17]/85 backdrop-blur-md rounded-2xl p-3 sm:p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.5)] border border-white/15 z-10">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="w-6 h-6 rounded-full bg-[#FF6FAE] flex items-center justify-center text-[#351D32] text-[10px] font-bold">
                    ✦
                  </span>
                  <div>
                    <div className="font-display font-extrabold text-xs sm:text-sm text-[#FFFDFE]">
                      26,807
                    </div>
                    <div className="text-[9px] text-[#E8CBD8]/70 font-mono">
                      Daily Itineraries
                    </div>
                  </div>
                </div>
                <svg className="w-24 h-5 stroke-[#FF6FAE] fill-none stroke-[2]" viewBox="0 0 100 20">
                  <path d="M0,15 Q25,5 50,12 T100,6" />
                </svg>
              </div>

              {/* Floating Widget 3: Bottom Right (Immersion Rate) */}
              <div className="absolute bottom-5 right-5 bg-[#140D17]/85 backdrop-blur-md rounded-2xl p-3 sm:p-3.5 shadow-[0_8px_25px_rgba(0,0,0,0.5)] border border-white/15 z-10 hidden sm:block">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-[#FF6FAE] text-xs">♥</span>
                  <span className="font-display font-bold text-xs sm:text-sm text-[#FFFDFE]">
                    99.4%
                  </span>
                </div>
                <div className="text-[9px] text-[#E8CBD8]/70 font-medium">Immersion Index</div>
                <div className="text-[9px] font-bold text-[#FFD1E3] flex items-center gap-0.5 mt-0.5 font-mono">
                  <span>▲</span> Exceptional
                </div>
              </div>
            </div>

            {/* Bottom Sub-Row: Cards 6 & 7 */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 sm:gap-6">
              {/* Card 6: Bottom-Left Center (Atmosphere & Palette Swatches) */}
              <div className="sm:col-span-5 bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[170px]">
                <div>
                  <div className="font-display font-bold text-base text-[#FFFDFE]">
                    ATMOSPHERE
                  </div>
                  <div className="text-xs text-[#FFD1E3]/75 font-mono mt-0.5">
                    Bright Sakura Sunset
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-3">
                  <div className="w-7 h-6 rounded-md bg-[#09080B] border border-white/20 shadow-sm" title="#09080B Deep Charcoal" />
                  <div className="w-7 h-6 rounded-md bg-[#351D32] border border-white/20 shadow-sm" title="#351D32 Muted Plum" />
                  <div className="w-7 h-6 rounded-md bg-[#FF6FAE] shadow-sm" title="#FF6FAE Rose" />
                  <div className="w-7 h-6 rounded-md bg-[#FFD1E3] shadow-sm" title="#FFD1E3 Light Blush" />
                </div>
              </div>

              {/* Card 7: Bottom-Right Center (Intelligent Curation & Paris Spring) */}
              <div className="sm:col-span-7 bento-card bento-card-glass p-6 sm:p-7 flex items-center justify-between h-[170px] relative overflow-hidden group">
                <div className="max-w-[62%] z-10">
                  <h4 className="font-display font-bold text-sm sm:text-base text-[#FFFDFE] leading-snug tracking-tight">
                    YOUR JOURNEY, INTELLIGENTLY CURATED
                  </h4>
                  <p className="text-xs text-[#E8CBD8]/75 font-light mt-1.5 leading-relaxed">
                    Tripora crafts cinematic, autonomous itineraries for the conscious soul.
                  </p>
                </div>
                <div className="relative w-28 sm:w-32 h-28 sm:h-32 -mr-3 sm:-mr-1 flex-shrink-0 rounded-2xl overflow-hidden border border-white/15">
                  <Image
                    src="/tripora-paris.jpg"
                    alt="Paris spring twilight with blooming sakura and Eiffel Tower"
                    fill
                    sizes="128px"
                    className="object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/60 via-transparent to-transparent" />
                </div>
              </div>

            </div>

          </div>

          {/* ================================================================= */}
          {/* COLUMN 3: RIGHT COLUMN (Cards 8 & 9)                              */}
          {/* ================================================================= */}
          <div className="lg:col-span-3 flex flex-col gap-5 sm:gap-6">
            {/* Card 8: Top Right (Collective of Travel Cinematographers + Swiss Alps) */}
            <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col justify-between h-[480px] sm:h-[510px] lg:h-[520px] relative overflow-hidden group">
              <div>
                <h3 className="font-display font-bold text-base sm:text-lg text-[#FFFDFE] tracking-tight leading-snug">
                  Collective of Travel Cinematographers &amp; Guides
                </h3>
                {/* Overlapping Avatar Stack */}
                <div className="flex items-center -space-x-2 mt-4">
                  {["/preset-crystal.jpg", "/travel-poster.jpg", "/preset-cyberpunk.jpg"].map((src, i) => (
                    <div key={i} className="relative w-8 h-8 rounded-full border-2 border-[#150B17] overflow-hidden">
                      <Image src={src} alt="Travel guide" fill sizes="32px" className="object-cover" />
                    </div>
                  ))}
                  <div className="w-8 h-8 rounded-full border-2 border-[#150B17] bg-[#351D32] text-[10px] font-bold text-[#FFD1E3] flex items-center justify-center">
                    +24
                  </div>
                </div>
              </div>

              {/* Daily Expeditions Metric */}
              <div className="my-2">
                <div className="text-[10px] uppercase font-mono tracking-wider text-[#FF9FC7]">
                  DAILY DEPARTURES
                </div>
                <div className="flex items-baseline gap-3 mt-0.5">
                  <span className="font-display font-extrabold text-3xl sm:text-4xl text-[#FFFDFE] tracking-tight">
                    54
                  </span>
                  <span className="text-xs font-bold text-[#FF6FAE]">
                    +40%
                  </span>
                </div>
              </div>

              {/* Swiss Alps Alpine Sanctuary Window */}
              <div className="relative w-full h-40 sm:h-44 rounded-2xl overflow-hidden border border-white/15 shadow-inner">
                <Image
                  src="/tripora-swiss.jpg"
                  alt="Swiss Alps Alpine lake at twilight with pink Alpenglow"
                  fill
                  sizes="(max-width: 1024px) 100vw, 320px"
                  className="object-cover group-hover:scale-105 transition-transform duration-500"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09080B]/80 via-transparent to-transparent" />
                <span className="absolute bottom-2.5 left-2.5 text-[9px] font-mono tracking-wider uppercase text-[#FFD1E3]">
                  SWISS ALPS ✦ 2,450M
                </span>
              </div>
            </div>

            {/* Card 9: Bottom Right (TRIPORA Emblem & Travel Beyond the Ordinary) */}
            <div className="bento-card bento-card-glass p-6 sm:p-7 flex flex-col items-center justify-center text-center h-[230px] sm:h-[250px] lg:h-[260px]">
              <div className="relative w-16 h-16 mb-3">
                <svg className="w-full h-full text-[#FF9FC7]" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="5">
                  <circle cx="50" cy="35" r="22" strokeOpacity="0.85" />
                  <circle cx="35" cy="65" r="22" strokeOpacity="0.85" />
                  <circle cx="65" cy="65" r="22" strokeOpacity="0.85" />
                </svg>
              </div>
              <div className="font-display font-black text-2xl tracking-[0.25em] text-[#FFFDFE] uppercase">
                TRIPORA
              </div>
              <div className="text-[10px] font-mono tracking-widest text-[#FF9FC7] uppercase mt-1">
                TRAVEL BEYOND THE ORDINARY
              </div>
            </div>

          </div>

        </div>
        )}
      </div>
    </section>

    {/* ========================================================================= */}
    {/* SECTION 3: TRIPORA AGRA DESTINATION EXPLORER (Scroll-Controlled 360° Taj) */}
    {/* ========================================================================= */}
    <AgraDestinationExplorer mode={mode} />

    {/* ========================================================================= */}
    {/* TRIPORA GLOBAL LUXURY FOOTER                                              */}
    {/* ========================================================================= */}
    <footer id="about" className="relative z-30 w-full bg-[#08070A] border-t border-white/[0.08] py-14 sm:py-20 px-6 sm:px-10 lg:px-12 text-[#E8CBD8]/80">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <span className="font-display font-black text-2xl tracking-[0.2em] uppercase text-[#FFFDFE]">
              TRIPORA
            </span>
            <span className="text-[10px] font-mono text-[#FF9FC7] px-2 py-0.5 rounded-full bg-[#FF9FC7]/10 border border-[#FF9FC7]/20 uppercase">
              {isOwnerMode ? "OWNER EDITION" : "STUDIO EDITION"}
            </span>
          </div>
          <p className="text-xs text-[#E8CBD8]/70 max-w-sm font-light">
            {isOwnerMode
              ? "Authorized Tripora Owner Portal for live booking management, verified revenue tracking, package publishing, and bespoke travel quotations."
              : "Architecting next-generation cinematic travel experiences with AI-driven discovery, atmospheric light intelligence, and immersive spatial exploration."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 sm:gap-10 text-xs font-mono tracking-widest uppercase">
          <a
            href="#destinations"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection("destinations");
            }}
            className="hover:text-[#FF9FC7] transition-colors"
          >
            Destinations
          </a>
          <a
            href="#experiences"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection("experiences");
            }}
            className="hover:text-[#FF9FC7] transition-colors"
          >
            {isOwnerMode ? "Overview" : "Experiences"}
          </a>
          <a
            href="#explore"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection("explore");
            }}
            className="hover:text-[#FF9FC7] transition-colors"
          >
            Agra Explorer
          </a>
          {isOwnerMode ? (
            <>
              <Link href="/owner/bookings" className="hover:text-[#FF9FC7] transition-colors">
                Bookings
              </Link>
              <Link href="/owner/packages" className="hover:text-[#FF9FC7] transition-colors">
                Packages
              </Link>
              <Link href="/owner/destinations" className="hover:text-[#FF9FC7] transition-colors">
                Destinations Admin
              </Link>
              <Link href="/owner/custom-trips" className="hover:text-[#FF9FC7] transition-colors">
                Custom Quotes
              </Link>
            </>
          ) : (
            <>
              <Link href="/packages" className="hover:text-[#FF9FC7] transition-colors">
                Packages
              </Link>
              <Link href="/custom-trips" className="hover:text-[#FF9FC7] transition-colors">
                Custom Quotes
              </Link>
              <Link href="/bookings" className="hover:text-[#FF9FC7] transition-colors">
                My Bookings
              </Link>
              <Link href="/trips" className="hover:text-[#FF9FC7] transition-colors">
                Cart
              </Link>
            </>
          )}
          <span className="text-white/20">|</span>
          <span className="text-[#FFD1E3]">© 2026 TRIPORA EXPEDITIONS</span>
        </div>
      </div>
    </footer>
  </main>
  );
}
