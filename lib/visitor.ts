"use client";

import type { FavoriteRecord, TripRecord } from "./types";

const VISITOR_ID_KEY = "tripora_visitor_id";
const LOCAL_FAVORITES_KEY = "tripora_local_favorites";
const LOCAL_TRIPS_KEY = "tripora_local_trips";

export function getOrCreateVisitorId(): string {
  if (typeof window === "undefined") return "visitor-ssr";

  try {
    const existing = window.localStorage.getItem(VISITOR_ID_KEY);
    if (existing && existing.trim().length >= 6) {
      return existing;
    }
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `v_${crypto.randomUUID()}`
        : `v_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(VISITOR_ID_KEY, generated);
    return generated;
  } catch {
    return "v_ephemeral";
  }
}

export function getLocalFavorites(): FavoriteRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as FavoriteRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalFavorites(items: FavoriteRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalTrips(): TripRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_TRIPS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TripRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalTrips(items: TripRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LOCAL_TRIPS_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}
