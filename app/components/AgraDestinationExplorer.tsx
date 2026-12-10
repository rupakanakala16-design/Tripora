"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Image from "next/image";
import Link from "next/link";
import { AGRA_MUST_SEE_IDS, INITIAL_DESTINATIONS } from "@/lib/destinations";
import type { DestinationRecord } from "@/lib/types";
import { useVisitorData } from "@/lib/useVisitorData";

interface MustSeeDestination {
  id: string;
  name: string;
  category: string;
  location: string;
  image: string;
  tag: string;
  summary: string;
  timing: string;
  entryFee: string;
  bestAngle: string;
  distance: string;
}

function toMustSeeDestination(dest: DestinationRecord): MustSeeDestination {
  return {
    id: dest.id,
    name: dest.name,
    category: dest.category || "Heritage Destination",
    location: dest.location || dest.region,
    image: dest.image_url,
    tag: dest.tag || dest.season,
    distance: dest.distance || "Agra Region",
    summary: dest.description,
    timing: dest.timing || "06:00 AM – 06:00 PM",
    entryFee: dest.entryFee || "Standard Monument Entry",
    bestAngle: dest.bestAngle || `Golden hour viewpoint at ${dest.name}`,
  };
}

const MUST_SEE_DESTINATIONS: MustSeeDestination[] = INITIAL_DESTINATIONS.filter((d) =>
  (AGRA_MUST_SEE_IDS as readonly string[]).includes(d.id)
).map(toMustSeeDestination);

const TOTAL_TAJ_FRAMES = 120;

export default function AgraDestinationExplorer({
  mode = "customer",
}: {
  mode?: "customer" | "owner";
} = {}) {
  const isOwnerMode = mode === "owner";
  const [mustSeeDestinations, setMustSeeDestinations] =
    useState<MustSeeDestination[]>(MUST_SEE_DESTINATIONS);
  const [selectedDestination, setSelectedDestination] = useState<MustSeeDestination | null>(null);
  const [planningAgraTrip, setPlanningAgraTrip] = useState(false);
  const [agraTripStatus, setAgraTripStatus] = useState<string | null>(null);

  const { isFavorite, toggleFavorite, createTrip } = useVisitorData({ enabled: !isOwnerMode });
  const isLiked = !isOwnerMode && isFavorite("taj-mahal");

  // Hydrate Agra destinations from backend API
  useEffect(() => {
    let active = true;
    const loadAgraDestinations = async () => {
      try {
        const res = await fetch("/api/destinations?q=agra");
        if (!res.ok) return;
        const json = await res.json();
        if (!active || !Array.isArray(json.destinations)) return;
        const agraMustSee = (json.destinations as DestinationRecord[])
          .filter((d) => (AGRA_MUST_SEE_IDS as readonly string[]).includes(d.id))
          .map(toMustSeeDestination);
        if (agraMustSee.length > 0) {
          setMustSeeDestinations(agraMustSee);
        }
      } catch {
        // Keep initial seed list
      }
    };
    void loadAgraDestinations();
    return () => {
      active = false;
    };
  }, []);

  const handleOpenSpotlight = useCallback(async (dest: MustSeeDestination) => {
    setSelectedDestination(dest);
    setAgraTripStatus(null);
    try {
      const res = await fetch(`/api/destinations/${encodeURIComponent(dest.id)}`);
      if (res.ok) {
        const json = await res.json();
        if (json.destination) {
          setSelectedDestination(toMustSeeDestination(json.destination as DestinationRecord));
        }
      }
    } catch {
      // Keep local card details
    }
  }, []);

  const handlePlanAgraTrip = useCallback(
    async (dest: MustSeeDestination) => {
      setPlanningAgraTrip(true);
      setAgraTripStatus(null);
      const res = await createTrip(dest.id, `${dest.tag} & ${dest.category}`);
      setPlanningAgraTrip(false);
      if (res.error) {
        setAgraTripStatus(res.error);
      } else {
        setAgraTripStatus(
          res.saveStatus?.storage === "supabase"
            ? "Trip plan saved to Cart (Cloud)."
            : "Trip plan saved to Cart (Local)."
        );
      }
    },
    [createTrip]
  );

  // Close Spotlight Modal on Escape key
  useEffect(() => {
    if (!selectedDestination) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSelectedDestination(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedDestination]);

  // Canvas & Frame Engine Refs
  const outerContainerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const framesRef = useRef<(ImageBitmap | null)[]>(new Array(TOTAL_TAJ_FRAMES).fill(null));
  const blobsRef = useRef<(Blob | null)[]>(new Array(TOTAL_TAJ_FRAMES).fill(null));
  const loadingSetRef = useRef<Set<number>>(new Set());
  const currentFrameRef = useRef<number>(0);
  const currentSpeedRef = useRef<number>(0.12);
  const scrollVelocityRef = useRef<number>(0);
  const lastScrollYRef = useRef<number>(0);
  const lastScrollTimeRef = useRef<number>(0);
  const rafIdRef = useRef<number | null>(null);
  const lastDrawnIndexRef = useRef<number>(-1);
  const lastPrioritizedRef = useRef<number>(-1);
  const isVisibleRef = useRef<boolean>(false);
  const hasPreloadedRef = useRef<boolean>(false);
  const dimsRef = useRef<{ w: number; h: number; dpr: number }>({ w: 0, h: 0, dpr: 1 });
  const tajRectRef = useRef<{ imgW: number; imgH: number; x: number; y: number; drawW: number; drawH: number }>({
    imgW: 0,
    imgH: 0,
    x: 0,
    y: 0,
    drawW: 0,
    drawH: 0,
  });

  // Helper: Build frame url for Taj Mahal WebP frames
  const getFrameUrl = useCallback((index: number) => {
    const padded = String(index + 1).padStart(3, "0");
    return `/taj-frames/taj-frame-${padded}.webp`;
  }, []);

  // Update cached canvas dimensions on resize only (avoids layout thrashing)
  const updateDimensions = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const isMobile = window.innerWidth < 768;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobile ? 1.25 : 1.5);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0) return;

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext("2d", { alpha: true });
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "medium";
    }

    dimsRef.current = { w, h, dpr };
    tajRectRef.current.imgW = 0; // Invalidate cached framing geometry
  }, []);

    // Draw Taj Mahal frame with cached geometry and transform (no save/scale/restore per frame)
    const drawTajFrame = useCallback((bmp: ImageBitmap) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d", { alpha: true });
      if (!ctx) return;

      if (dimsRef.current.w === 0 || dimsRef.current.h === 0) {
        updateDimensions();
      }
      const { w, h } = dimsRef.current;
      if (w === 0 || h === 0) return;

      ctx.clearRect(0, 0, w, h);

      const imgW = bmp.width;
      const imgH = bmp.height;
      if (imgW <= 0 || imgH <= 0) return;

      const cached = tajRectRef.current;
      if (cached.imgW !== imgW || cached.imgH !== imgH) {
        // Monument occupies ~81% of frame width; scale to w * 1.16 so minarets fit cleanly
        const scale = (w * 1.16) / imgW;
        const drawW = imgW * scale;
        const drawH = imgH * scale;
        cached.imgW = imgW;
        cached.imgH = imgH;
        cached.drawW = drawW;
        cached.drawH = drawH;
        cached.x = (w - drawW) / 2;
        cached.y = h - drawH;
      }

      ctx.drawImage(bmp, cached.x, cached.y, cached.drawW, cached.drawH);
    }, [updateDimensions]);

    // Render target frame or nearest loaded fallback (no black screens)
    const renderFrameIndex = useCallback(
      (index: number) => {
        const clamped = Math.max(0, Math.min(TOTAL_TAJ_FRAMES - 1, Math.round(index)));
        const direct = framesRef.current[clamped];

        if (direct) {
          drawTajFrame(direct);
          lastDrawnIndexRef.current = clamped;
          return;
        }

        // Outward search for closest available frame
        for (let offset = 1; offset < TOTAL_TAJ_FRAMES; offset++) {
          const lower = clamped - offset;
          if (lower >= 0) {
            const lBmp = framesRef.current[lower];
            if (lBmp) {
              drawTajFrame(lBmp);
              lastDrawnIndexRef.current = lower;
              return;
            }
          }
          const upper = clamped + offset;
          if (upper < TOTAL_TAJ_FRAMES) {
            const uBmp = framesRef.current[upper];
            if (uBmp) {
              drawTajFrame(uBmp);
              lastDrawnIndexRef.current = upper;
              return;
            }
          }
        }
      },
      [drawTajFrame]
    );

    // Concurrency-limited off-thread ImageBitmap decode queue
    const loadQueueRef = useRef<{ index: number; priority: boolean; onLoaded?: () => void }[]>([]);
    const queuedSetRef = useRef<Set<number>>(new Set());
    const activeLoadsRef = useRef<number>(0);
    const isUnmountedRef = useRef<boolean>(false);

    const pumpTajQueue = useCallback(() => {
      const pump = () => {
        if (isUnmountedRef.current) return;
        const MAX_CONCURRENT = 4;
        const isMobileViewport = typeof window !== "undefined" && window.innerWidth < 768;

        while (activeLoadsRef.current < MAX_CONCURRENT && loadQueueRef.current.length > 0) {
          const job = loadQueueRef.current.shift();
          if (!job) break;
          queuedSetRef.current.delete(job.index);
          if (framesRef.current[job.index] || loadingSetRef.current.has(job.index)) {
            continue;
          }

          activeLoadsRef.current++;
          loadingSetRef.current.add(job.index);

          const runLoad = async () => {
            try {
              let blob = blobsRef.current[job.index];
              if (!blob) {
                const res = await fetch(getFrameUrl(job.index));
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                blob = await res.blob();
                blobsRef.current[job.index] = blob;
              }
              if (isUnmountedRef.current) return;

              let bmp: ImageBitmap;
              if (isMobileViewport) {
                try {
                  bmp = await createImageBitmap(blob, {
                    resizeWidth: 854,
                    resizeHeight: 480,
                    resizeQuality: "medium",
                  });
                } catch {
                  bmp = await createImageBitmap(blob);
                }
              } else {
                bmp = await createImageBitmap(blob);
              }

              if (isUnmountedRef.current) {
                bmp.close();
                return;
              }

              framesRef.current[job.index] = bmp;
              if (job.onLoaded) job.onLoaded();
              const currentTarget = Math.round(currentFrameRef.current) % TOTAL_TAJ_FRAMES;
              if (currentTarget === job.index && lastDrawnIndexRef.current !== job.index) {
                renderFrameIndex(job.index);
              }
            } catch {
              // Skip failed frame gracefully; fallback uses nearest loaded frame
            } finally {
              loadingSetRef.current.delete(job.index);
              activeLoadsRef.current = Math.max(0, activeLoadsRef.current - 1);
              pump();
            }
          };

          void runLoad();
        }
      };
      pump();
    }, [getFrameUrl, renderFrameIndex]);

    const loadSingleFrame = useCallback(
      (idx: number, onLoaded?: () => void, priority = false) => {
        if (isUnmountedRef.current || idx < 0 || idx >= TOTAL_TAJ_FRAMES) return;
        if (framesRef.current[idx] || loadingSetRef.current.has(idx)) return;
        if (queuedSetRef.current.has(idx)) {
          if (priority) {
            const existingIdx = loadQueueRef.current.findIndex((j) => j.index === idx);
            if (existingIdx > 0) {
              const [item] = loadQueueRef.current.splice(existingIdx, 1);
              item.priority = true;
              loadQueueRef.current.unshift(item);
            }
          }
          return;
        }

        queuedSetRef.current.add(idx);
        const entry = { index: idx, priority, onLoaded };
        if (priority) {
          loadQueueRef.current.unshift(entry);
        } else {
          loadQueueRef.current.push(entry);
        }
        pumpTajQueue();
      },
      [pumpTajQueue]
    );

    // Priority preloader around current rotation angle in active direction
    const prioritizeFramesAround = useCallback(
      (centerIndex: number, dir = 1) => {
        if (centerIndex === lastPrioritizedRef.current) return;
        lastPrioritizedRef.current = centerIndex;
        loadSingleFrame(centerIndex, undefined, true);
        for (let r = 1; r <= 6; r++) {
          loadSingleFrame((centerIndex + r * dir + TOTAL_TAJ_FRAMES) % TOTAL_TAJ_FRAMES, undefined, true);
        }
      },
      [loadSingleFrame]
    );

    // Wake loop helper - continuous auto-rotation with velocity-based scroll & drag influence
    const wakeLoop = useCallback(() => {
      if (!rafIdRef.current && isVisibleRef.current && !isUnmountedRef.current) {
        const prefersReducedMotion =
          typeof window !== "undefined" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const baseSpeed = prefersReducedMotion ? 0 : 0.12;

        const loop = () => {
          if (!isVisibleRef.current || isUnmountedRef.current) {
            rafIdRef.current = null;
            return;
          }

          // 1. Smoothly decay scroll/drag velocity to 0
          scrollVelocityRef.current *= 0.91;
          if (Math.abs(scrollVelocityRef.current) < 0.003) {
            scrollVelocityRef.current = 0;
          }

          // 2. Target rotation speed combines base automatic rotation + scroll/drag velocity
          const targetSpeed = baseSpeed + scrollVelocityRef.current;

          // 3. Smoothly lerp actual speed toward target speed
          currentSpeedRef.current += (targetSpeed - currentSpeedRef.current) * 0.14;

          if (prefersReducedMotion && Math.abs(currentSpeedRef.current) < 0.004 && scrollVelocityRef.current === 0) {
            rafIdRef.current = null;
            return;
          }

          // 4. Advance frame with continuous modulo wraparound (NEVER resets to 0)
          let nextFrame = currentFrameRef.current + currentSpeedRef.current;
          while (nextFrame >= TOTAL_TAJ_FRAMES) {
            nextFrame -= TOTAL_TAJ_FRAMES;
          }
          while (nextFrame < 0) {
            nextFrame += TOTAL_TAJ_FRAMES;
          }
          currentFrameRef.current = nextFrame;

          // 5. Draw only when frame index changes
          const frameToDraw = Math.round(currentFrameRef.current) % TOTAL_TAJ_FRAMES;
          if (frameToDraw !== lastDrawnIndexRef.current) {
            renderFrameIndex(frameToDraw);
          }

          rafIdRef.current = requestAnimationFrame(loop);
        };

        rafIdRef.current = requestAnimationFrame(loop);
      }
    }, [renderFrameIndex]);

    // Preload and Scroll Setup (defers 120-frame preloading until user nears Agra section)
    useEffect(() => {
      isUnmountedRef.current = false;
      updateDimensions();

      // Load only frame 0 immediately for instant poster render without starving Hero
      loadSingleFrame(
        0,
        () => {
          renderFrameIndex(0);
        },
        true
      );

      let preloadTimer: ReturnType<typeof setTimeout> | null = null;
      const startTajPreload = () => {
        if (hasPreloadedRef.current || isUnmountedRef.current) return;
        hasPreloadedRef.current = true;

        // Milestone anchor frames first
        [15, 30, 45, 60, 75, 90, 105, 119].forEach((f) => loadSingleFrame(f, undefined, true));

        // Progressive background batching (2-3 frames per idle step)
        let batchStart = 1;
        const batchStep = typeof window !== "undefined" && window.innerWidth < 768 ? 2 : 4;
        const preloadAll = () => {
          if (isUnmountedRef.current || batchStart >= TOTAL_TAJ_FRAMES) return;
          const batchEnd = Math.min(batchStart + batchStep, TOTAL_TAJ_FRAMES);
          for (let i = batchStart; i < batchEnd; i++) {
            loadSingleFrame(i);
          }
          batchStart = batchEnd;
          if (batchStart < TOTAL_TAJ_FRAMES) {
            if ("requestIdleCallback" in window) {
              (window as unknown as { requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => void }).requestIdleCallback(
                preloadAll,
                { timeout: 350 }
              );
            } else {
              preloadTimer = setTimeout(preloadAll, 75);
            }
          }
        };
        preloadAll();
      };

      // Scroll Listener: Only runs velocity logic when Agra Explorer is visible
      const handleScroll = () => {
        if (!isVisibleRef.current) return;

        const currentY = window.scrollY;
        const now = performance.now();
        const dt = Math.max(8, now - (lastScrollTimeRef.current || now));
        const dy = currentY - (lastScrollYRef.current || currentY);

        lastScrollYRef.current = currentY;
        lastScrollTimeRef.current = now;

        const pxPerMs = dy / dt;
        const influence = pxPerMs * 0.95;
        scrollVelocityRef.current = Math.max(-2.6, Math.min(2.6, influence));

        const dir = influence >= 0 ? 1 : -1;
        const currentIdx = Math.round(currentFrameRef.current) % TOTAL_TAJ_FRAMES;
        prioritizeFramesAround(currentIdx, dir);

        wakeLoop();
      };

      window.addEventListener("scroll", handleScroll, { passive: true });

      // Window Resize Handler with dimension caching
      let resizeTimer: ReturnType<typeof setTimeout> | null = null;
      const handleResize = () => {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          updateDimensions();
          renderFrameIndex(Math.round(currentFrameRef.current) % TOTAL_TAJ_FRAMES);
        }, 80);
      };
      window.addEventListener("resize", handleResize, { passive: true });

      // Near-viewport preloader (starts downloading Taj frames 700px before reaching section)
      let preloadObserver: IntersectionObserver | null = null;
      // Active visibility observer (runs 60fps loop ONLY when on-screen)
      let visibilityObserver: IntersectionObserver | null = null;

      if (typeof IntersectionObserver !== "undefined" && outerContainerRef.current) {
        preloadObserver = new IntersectionObserver(
          (entries) => {
            if (entries[0].isIntersecting) {
              startTajPreload();
              preloadObserver?.disconnect();
            }
          },
          { rootMargin: "300px 0px" }
        );
        preloadObserver.observe(outerContainerRef.current);

        visibilityObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            isVisibleRef.current = entry.isIntersecting;
            if (entry.isIntersecting) {
              startTajPreload();
              lastScrollYRef.current = window.scrollY;
              lastScrollTimeRef.current = performance.now();
              wakeLoop();
            } else if (rafIdRef.current) {
              cancelAnimationFrame(rafIdRef.current);
              rafIdRef.current = null;
            }
          },
          { threshold: 0.05 }
        );
        visibilityObserver.observe(outerContainerRef.current);
      } else {
        startTajPreload();
      }

      const frameBitmaps = framesRef.current;
      return () => {
        isUnmountedRef.current = true;
        window.removeEventListener("scroll", handleScroll);
        window.removeEventListener("resize", handleResize);
        if (resizeTimer) clearTimeout(resizeTimer);
        if (preloadTimer) clearTimeout(preloadTimer);
        preloadObserver?.disconnect();
        visibilityObserver?.disconnect();
        if (rafIdRef.current) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        for (let i = 0; i < frameBitmaps.length; i++) {
          frameBitmaps[i]?.close();
          frameBitmaps[i] = null;
        }
      };
    }, [loadSingleFrame, prioritizeFramesAround, renderFrameIndex, updateDimensions, wakeLoop]);

    // Pointer drag to rotate support (interactive 360° drag)
    const isDraggingRef = useRef<boolean>(false);
    const dragStartXRef = useRef<number>(0);

    const handlePointerDown = (e: React.PointerEvent) => {
      isDraggingRef.current = true;
      dragStartXRef.current = e.clientX;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    };

    const handlePointerMove = (e: React.PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - dragStartXRef.current;
      dragStartXRef.current = e.clientX;
      // Inject responsive drag velocity and prioritize frames in drag direction
      const velocity = Math.max(-3.0, Math.min(3.0, -(dx / 4.2)));
      scrollVelocityRef.current = velocity;
      const currentIdx = Math.round(currentFrameRef.current) % TOTAL_TAJ_FRAMES;
      prioritizeFramesAround(currentIdx, velocity >= 0 ? 1 : -1);
      wakeLoop();
    };

    const handlePointerUp = (e: React.PointerEvent) => {
      isDraggingRef.current = false;
      try {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      } catch {
        // Ignore pointer release errors
      }
    };

    return (
      <section
        id="explore"
        ref={outerContainerRef}
        className="relative w-full min-h-[92vh] lg:h-[100vh] overflow-hidden bg-[#0A070D] flex items-center justify-center py-4 sm:py-6 lg:py-4 px-3 sm:px-5 lg:px-7 text-[#FFF8FC]"
      >
        {/* ========================================================================= */}
        {/* ATMOSPHERIC SUNSET BEACH BACKDROP (SUBTLE MOOD, NOT DOMINANT)             */}
        {/* ========================================================================= */}
        <div className="absolute inset-0 w-full h-full pointer-events-none z-0">
          <Image
            src="/destinations/agra-beach-sunset.jpg"
            alt="Agra tropical ocean sunset beach"
            fill
            loading="lazy"
            quality={75}
            sizes="100vw"
            className="object-cover object-center filter brightness-[0.70] saturate-[1.12]"
          />
          {/* Deep atmospheric veil ensuring the beach stays a subtle background */}
          <div className="absolute inset-0 bg-[#0c0813]/65" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A070D] via-transparent to-[#0A070D] opacity-90" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0A070D]/40 via-transparent to-[#0A070D]/40" />
        </div>

        {/* ========================================================================= */}
        {/* MAIN TWO-PANEL COMPOSITION (PANELS OCCUPY ~92-96% OF VIEWPORT HEIGHT)     */}
        {/* ========================================================================= */}
        <div className="relative z-20 w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch h-full max-h-[820px] lg:h-[calc(100vh-3.5rem)]">
          
          {/* ============================================================= */}
          {/* LEFT PANEL: 60% Width (col-span-7) - Taj Mahal 3D Showcase    */}
          {/* ============================================================= */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="lg:col-span-7 rounded-[30px] sm:rounded-[36px] bg-[rgba(18,12,24,0.78)] backdrop-blur-md border border-[#F49AC3]/30 shadow-[0_30px_90px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.14),0_0_35px_rgba(244,154,195,0.06)] p-6 sm:p-7 lg:p-8 flex flex-col justify-between relative overflow-hidden group select-none cursor-grab active:cursor-grabbing min-h-[540px] lg:min-h-0"
          >
            {/* 360° Taj Mahal Canvas Animation Engine - Seamlessly blended into sunset clouds */}
            <canvas
              ref={canvasRef}
              style={{
                maskImage: "linear-gradient(to bottom, transparent 0%, transparent 16%, black 36%, black 100%)",
                WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, transparent 16%, black 36%, black 100%)",
              }}
              className="absolute inset-0 w-full h-full object-cover z-0 pointer-events-none [transform:translateZ(0)]"
            />

            {/* Subtle Atmospheric Vignette over Canvas for Text Contrast */}
            <div className="absolute inset-0 bg-gradient-to-r from-[rgba(18,12,24,0.65)] via-[rgba(18,12,24,0.15)] to-transparent pointer-events-none z-10" />
            <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-[rgba(18,12,24,0.60)] via-transparent to-transparent pointer-events-none z-10" />

            {/* Top Left: Editorial Identity */}
            <div className="relative z-20 pointer-events-none">
              {/* Eyebrow with pink accent bar */}
              <div className="flex items-center gap-2 mb-2 sm:mb-2.5">
                <span className="w-0.5 h-3.5 bg-[#FF78B4] rounded-full" />
                <span className="text-[11px] font-mono tracking-[0.2em] uppercase text-[#F49AC3] font-semibold">
                  TRIPORA DESTINATION GUIDE
                </span>
              </div>

              {/* Big Bold Headline: AGRA */}
              <h2 className="font-display font-black text-5xl sm:text-6xl lg:text-7xl xl:text-8xl tracking-[-0.035em] leading-[0.92] text-white mb-2 drop-shadow-sm">
                AGRA
              </h2>

              {/* Country line: India with Indian Flag */}
              <div className="flex items-center gap-2.5 text-lg sm:text-xl font-semibold text-white mb-2.5">
                <span>India</span>
                <span className="w-5 h-3.5 rounded-[3px] overflow-hidden inline-flex border border-white/20 shadow-sm">
                  <svg className="w-full h-full" viewBox="0 0 30 20">
                    <rect width="30" height="6.67" fill="#FF9933" />
                    <rect y="6.67" width="30" height="6.67" fill="#FFFFFF" />
                    <rect y="13.33" width="30" height="6.67" fill="#138808" />
                    <circle cx="15" cy="10" r="2.2" fill="none" stroke="#000080" strokeWidth="0.7" />
                  </svg>
                </span>
              </div>

              {/* Short Editorial Summary */}
              <p className="text-xs sm:text-sm text-white/90 font-light leading-relaxed max-w-sm mb-3.5 drop-shadow-sm">
                Home to the magnificent Taj Mahal, a timeless symbol of love, architecture and unforgettable beauty.
              </p>

              {/* Frosted Weather Pill */}
              <div className="pointer-events-auto inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-white/[0.12] backdrop-blur-md border border-white/20 text-xs text-white shadow-sm">
                <span className="text-base leading-none">⛅</span>
                <div className="flex items-baseline gap-1.5">
                  <span className="font-bold text-white">28°C</span>
                  <span className="text-[11px] text-white/80">Partly Sunny</span>
                </div>
              </div>
            </div>

            {/* Bottom: Floating Taj Mahal Information Card (Exact Reference Pill) */}
            <div className="relative z-20 w-full mt-auto pt-4 pointer-events-none">
              <div className="pointer-events-auto w-full p-2.5 sm:p-3 rounded-full bg-[rgba(26,14,32,0.86)] backdrop-blur-md border border-[#F49AC3]/40 shadow-[0_16px_40px_rgba(0,0,0,0.6)] flex items-center justify-between gap-3">
                {/* Left: Glowing Sakura Pin Icon + Details */}
                <div className="flex items-center gap-3 min-w-0 pl-1">
                  <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-gradient-to-tr from-[#9C326A] to-[#E2669C] flex items-center justify-center text-white flex-shrink-0 shadow-[0_0_15px_rgba(226,102,156,0.4)]">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-sm sm:text-base text-white tracking-tight truncate">
                        Taj Mahal
                      </h3>
                      <span className="text-[9px] font-mono text-[#FFAFD2] uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#6B224F]/70 border border-[#FF78B4]/30 font-semibold whitespace-nowrap">
                        7 WONDERS
                      </span>
                    </div>
                    <p className="text-[11px] text-white/75 truncate mt-0.5">
                      Dharmapuri, Forest Colony, Agra
                    </p>
                  </div>
                </div>

                {/* Right: Favorite Heart & Navigation Icons */}
                <div className="flex items-center gap-2 flex-shrink-0 pr-1">
                  {!isOwnerMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavorite("taj-mahal");
                      }}
                      aria-label={isLiked ? "Remove Taj Mahal from favorites" : "Save Taj Mahal to favorites"}
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center border transition-all duration-300 ${
                        isLiked
                          ? "bg-[#FF78B4]/30 border-[#FF78B4] text-[#FF78B4] shadow-[0_0_12px_rgba(255,120,180,0.5)]"
                          : "bg-white/[0.08] hover:bg-white/[0.18] border-white/20 text-white"
                      }`}
                      title={isLiked ? "Saved to favorites" : "Save destination"}
                    >
                      <svg
                        className={`w-4 h-4 transition-transform duration-200 ${isLiked ? "scale-110 fill-[#FF78B4]" : "fill-none"}`}
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z" />
                      </svg>
                    </button>
                  )}

                  <a
                    href="https://maps.google.com/?q=Taj+Mahal+Agra"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.08] hover:bg-white/[0.18] border border-white/20 text-white flex items-center justify-center transition-all duration-200 group"
                    title="Open navigation in Google Maps"
                  >
                    <svg className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z" />
                    </svg>
                  </a>
                </div>
              </div>
            </div>
          </div>

          {/* ============================================================= */}
          {/* RIGHT PANEL: 40% Width (col-span-5) - Must-See In Agra Glass Panel */}
          {/* ============================================================= */}
          <div className="lg:col-span-5 rounded-[30px] sm:rounded-[36px] bg-[rgba(18,12,24,0.78)] backdrop-blur-md border border-[#F49AC3]/30 shadow-[0_30px_90px_rgba(0,0,0,0.7),inset_0_1px_1px_rgba(255,255,255,0.14),0_0_35px_rgba(244,154,195,0.06)] p-6 sm:p-7 flex flex-col justify-between overflow-hidden">
            
            {/* Header */}
            <div className="mb-3 sm:mb-4">
              <div className="flex items-center gap-1.5 mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#FF78B4] animate-pulse" />
                <span className="text-[11px] font-mono tracking-widest uppercase text-[#FF78B4] font-semibold">
                  REGIONAL EXPEDITIONS
                </span>
              </div>
              <h3 className="font-display font-black text-2xl sm:text-3xl text-white tracking-tight mb-1.5 drop-shadow-sm">
                MUST-SEE IN AGRA
              </h3>
              <p className="text-xs sm:text-[13px] text-white/80 font-light leading-relaxed">
                Beyond the crown jewel, explore monumental red sandstone fortresses, sacred riverside gardens, and authentic artisan quarters.
              </p>
            </div>

            {/* 5 Vertical Destination Cards (Exact Reference List) */}
            <div className="flex flex-col gap-2 sm:gap-2.5 flex-1 justify-between">
              {mustSeeDestinations.map((dest) => {
                const bookmarked = isFavorite(dest.id);
                return (
                <div
                  key={dest.id}
                  onClick={() => void handleOpenSpotlight(dest)}
                  className="group flex items-center justify-between gap-3 p-2.5 rounded-2xl bg-[rgba(26,16,33,0.72)] hover:bg-[rgba(38,22,48,0.92)] border border-[#F49AC3]/20 hover:border-[#FF78B4]/50 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_8px_25px_rgba(244,154,195,0.15)] cursor-pointer"
                >
                  {/* Small thumbnail image */}
                  <div className="relative w-14 h-14 rounded-xl overflow-hidden flex-shrink-0 border border-white/15 shadow-inner">
                    <Image
                      src={dest.image}
                      alt={dest.name}
                      fill
                      sizes="70px"
                      className="object-cover group-hover:scale-108 transition-transform duration-500"
                    />
                  </div>

                  {/* Middle: Details */}
                  <div className="flex-1 min-w-0 pr-1">
                    <h4 className="font-display font-bold text-sm text-white group-hover:text-[#F49AC3] transition-colors truncate leading-snug">
                      {dest.name}
                    </h4>
                    <p className="text-[11px] font-mono text-[#F49AC3] font-medium truncate mt-0.5">
                      {dest.category}
                    </p>
                    <p className="text-[11px] text-white/70 flex items-center gap-1 truncate mt-0.5">
                      <svg className="w-3 h-3 text-[#FF78B4]/80 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                      </svg>
                      <span className="truncate">{dest.location}</span>
                    </p>
                  </div>

                  {/* Right: Interactive Bookmark Icon matching reference */}
                  {!isOwnerMode && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavorite(dest.id);
                      }}
                      aria-label={bookmarked ? `Remove ${dest.name} from favorites` : `Save ${dest.name} to favorites`}
                      title={bookmarked ? "Saved to favorites" : "Save destination"}
                      className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all mr-1 ${
                        bookmarked
                          ? "text-[#FF78B4] bg-[#FF78B4]/15"
                          : "text-white/60 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <svg
                        className={`w-4 h-4 ${bookmarked ? "fill-[#FF78B4]" : "fill-none"}`}
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                      </svg>
                    </button>
                  )}
                </div>
                );
              })}
            </div>

          </div>

        </div>

      {/* ========================================================================= */}
      {/* 4. INTERACTIVE DESTINATION SPOTLIGHT MODAL                                 */}
      {/* ========================================================================= */}
      {selectedDestination && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-2xl animate-in fade-in duration-200"
          onClick={() => setSelectedDestination(null)}
        >
          <div
            className="relative w-full max-w-xl bg-[#1c0f1e]/95 border border-[#FFD1E3]/30 rounded-3xl p-6 sm:p-8 shadow-[0_25px_80px_rgba(0,0,0,0.95)] text-left animate-in zoom-in-95 duration-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Ambient Corner Glow */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-[#FF9FC7]/10 rounded-full blur-3xl pointer-events-none" />

            {/* Modal Image Header */}
            <div className="relative w-full h-52 sm:h-60 rounded-2xl overflow-hidden border border-white/15 mb-5 shadow-lg">
              <Image
                src={selectedDestination.image}
                alt={selectedDestination.name}
                fill
                sizes="(max-width: 768px) 100vw, 600px"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1c0f1e] via-[#1c0f1e]/20 to-transparent" />
              
              <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between">
                <div>
                  <span className="text-[10px] font-mono tracking-widest uppercase text-[#FFD1E3] bg-[#09080B]/70 px-2.5 py-1 rounded-md border border-white/10 backdrop-blur-md">
                    {selectedDestination.category}
                  </span>
                  <h3 className="font-display font-extrabold text-2xl sm:text-3xl text-[#FFFDFE] tracking-tight mt-1.5 drop-shadow-md">
                    {selectedDestination.name}
                  </h3>
                </div>
                
                <span className="text-xs font-mono text-[#FF9FC7] bg-[#140D17]/80 px-2.5 py-1 rounded-full border border-[#FF9FC7]/30 backdrop-blur-md">
                  {selectedDestination.distance}
                </span>
              </div>

              {/* Close Button */}
              <button
                onClick={() => setSelectedDestination(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center text-xs backdrop-blur-md transition-colors"
                aria-label="Close modal"
              >
                ✕
              </button>
            </div>

            {/* Description */}
            <p className="text-xs sm:text-sm text-[#FFFDFE]/90 leading-relaxed font-light mb-5">
              {selectedDestination.summary}
            </p>

            {/* Practical Travel Telemetry */}
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl bg-white/[0.03] border border-white/10 text-xs font-mono mb-5">
              <div>
                <span className="text-[#E8CBD8]/70 block text-[10px] uppercase">Visiting Hours</span>
                <span className="text-[#FFFDFE] font-semibold">{selectedDestination.timing}</span>
              </div>
              <div>
                <span className="text-[#E8CBD8]/70 block text-[10px] uppercase">Entry Ticket</span>
                <span className="text-[#FF9FC7] font-semibold">{selectedDestination.entryFee}</span>
              </div>
              <div className="col-span-2 pt-2 border-t border-white/5">
                <span className="text-[#E8CBD8]/70 block text-[10px] uppercase">Optimal Photo Angle</span>
                <span className="text-[#FFD1E3] text-[11px]">{selectedDestination.bestAngle}</span>
              </div>
            </div>

            {/* Actions */}
            {agraTripStatus && (
              <div className="mb-3 px-3.5 py-2 rounded-xl bg-[#FF9FC7]/10 border border-[#FF9FC7]/30 text-xs font-mono text-[#FFD1E3] flex items-center justify-between gap-2">
                <span>{agraTripStatus}</span>
                <Link href="/trips" className="underline text-[#FF9FC7] hover:text-white whitespace-nowrap inline-flex items-center gap-1">
                  View Cart →
                </Link>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <a
                  href={`https://maps.google.com/?q=${encodeURIComponent(
                    selectedDestination.name + " " + selectedDestination.location
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-tripora-cta !py-2.5 !px-5 !text-xs"
                >
                  <span>Navigate on Google Maps →</span>
                </a>

                {isOwnerMode ? (
                  <Link
                    href="/owner/destinations"
                    className="px-3.5 py-2.5 rounded-full text-xs font-mono uppercase tracking-wider bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[#FFFDFE]"
                  >
                    Manage Destinations →
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(selectedDestination.id)}
                      className={`px-3.5 py-2.5 rounded-full text-xs font-mono uppercase tracking-wider border transition-colors ${
                        isFavorite(selectedDestination.id)
                          ? "bg-[#FF78B4]/20 border-[#FF78B4] text-[#FFD1E3]"
                          : "bg-white/[0.06] border-white/15 text-[#E8CBD8] hover:text-white"
                      }`}
                    >
                      {isFavorite(selectedDestination.id) ? "Saved ♥" : "Save"}
                    </button>

                    <button
                      type="button"
                      disabled={planningAgraTrip}
                      onClick={() => void handlePlanAgraTrip(selectedDestination)}
                      className="px-3.5 py-2.5 rounded-full text-xs font-mono uppercase tracking-wider bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-[#FFFDFE] disabled:opacity-60"
                    >
                      {planningAgraTrip ? "Adding..." : "Add to Cart"}
                    </button>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSelectedDestination(null)}
                className="text-xs font-semibold uppercase tracking-wider text-[#E8CBD8] hover:text-white"
              >
                Close
              </button>
            </div>

          </div>
        </div>
      )}
    </section>
  );
}
