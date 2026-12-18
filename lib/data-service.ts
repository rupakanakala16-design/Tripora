import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  INITIAL_DESTINATIONS,
  enrichDestination,
  searchLocalDestinations,
} from "./destinations";
import { isSupabaseReadConfigured, isSupabaseWriteConfigured, supabaseRest } from "./supabase";
import type { DestinationRecord } from "./types";

interface DbDestinationRow {
  id: string;
  name: string;
  region: string;
  description: string;
  coordinates: string;
  elevation: string;
  season: string;
  image_url: string;
  location?: string | null;
  highlight?: string | null;
  category?: string | null;
  attractions?: string[] | null;
  is_published?: boolean;
  is_visible?: boolean;
  created_at?: string;
  updated_at?: string;
}

function mapDbDestRow(row: DbDestinationRow): DestinationRecord {
  return enrichDestination({
    ...row,
    location: row.location ?? undefined,
    highlight: row.highlight ?? undefined,
    category: row.category ?? undefined,
    attractions: Array.isArray(row.attractions) ? row.attractions : undefined,
  });
}

const LOCAL_DESTINATIONS_STORE_PATH = path.join(
  os.tmpdir(),
  "tripora-destinations-store-v1.json"
);

let destMutex: Promise<unknown> = Promise.resolve();

function withDestLock<T>(task: () => Promise<T>): Promise<T> {
  const next = destMutex.then(task, task);
  destMutex = next.catch(() => undefined);
  return next;
}

async function readLocalDestinationsStore(): Promise<DestinationRecord[]> {
  try {
    const raw = await fs.readFile(LOCAL_DESTINATIONS_STORE_PATH, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const existingList = parsed.map((d) => enrichDestination(d));
      const existingIds = new Set(existingList.map((d) => d.id));
      const missingSeeds = INITIAL_DESTINATIONS.filter((d) => !existingIds.has(d.id)).map((d) =>
        enrichDestination(d)
      );
      if (missingSeeds.length > 0) {
        const merged = [...existingList, ...missingSeeds];
        await writeLocalDestinationsStore(merged);
        return merged;
      }
      return existingList;
    }
  } catch {
    // Seed initial destinations
  }
  const seeded = INITIAL_DESTINATIONS.map((d) => enrichDestination(d));
  await writeLocalDestinationsStore(seeded);
  return seeded;
}

async function writeLocalDestinationsStore(items: DestinationRecord[]): Promise<void> {
  const tmp = `${LOCAL_DESTINATIONS_STORE_PATH}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(items, null, 2), "utf8");
  await fs.rename(tmp, LOCAL_DESTINATIONS_STORE_PATH);
}

function cleanText(v: unknown, maxLen: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\u0000-\u001F\u007F]/g, " ").trim().slice(0, maxLen);
}

export function isValidSlugId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9-]{1,80}$/i.test(value.trim());
}

export function isValidVisitorId(value: unknown): value is string {
  return typeof value === "string" && /^[a-zA-Z0-9_-]{3,128}$/.test(value.trim());
}

export function isValidUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim())
  );
}

/**
 * Validates destination and package image locations against Tripora's supported origins
 * (matching CSP `img-src` and `next.config.ts` `images.remotePatterns`):
 * 1. Local app paths starting with a single `/` (e.g. `/destinations/...`, `/api/media/...`).
 * 2. HTTPS Supabase Storage public object URLs (`https://*.supabase.co/storage/v1/object/public/...`,
 *    or the configured `NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_URL` origin).
 */
export function isSafeImageUrlOrPath(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.includes("\\")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;

    const hostname = parsed.hostname.toLowerCase();
    const isSupabasePublicStorage =
      hostname.endsWith(".supabase.co") &&
      hostname.length > ".supabase.co".length &&
      parsed.pathname.startsWith("/storage/v1/object/public/");

    if (isSupabasePublicStorage) return true;

    const configuredSupabase = (
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      ""
    ).trim();
    if (configuredSupabase) {
      const configuredHost = new URL(configuredSupabase).hostname.toLowerCase();
      if (
        hostname === configuredHost &&
        parsed.pathname.startsWith("/storage/v1/object/public/")
      ) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

export async function listDestinations(
  query = "",
  options: { includeHidden?: boolean } = {}
): Promise<{
  destinations: DestinationRecord[];
  source: "supabase" | "local";
}> {
  const includeHidden = Boolean(options.includeHidden);

  if (isSupabaseReadConfigured()) {
    const filter = includeHidden ? "" : "is_published=eq.true&is_visible=eq.true&";
    const res = await supabaseRest<DbDestinationRow[]>(
      `destinations?${filter}select=*&order=created_at.asc`,
      { requireWriteKey: includeHidden && isSupabaseWriteConfigured() }
    );

    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const enriched = res.data.map(mapDbDestRow);
      const filtered = query.trim() ? searchLocalDestinations(query, enriched) : enriched;
      return { destinations: filtered, source: "supabase" };
    }
  }

  return withDestLock(async () => {
    const all = await readLocalDestinationsStore();
    const visible = includeHidden
      ? all
      : all.filter((d) => d.is_published !== false && d.is_visible !== false);
    const filtered = query.trim() ? searchLocalDestinations(query, visible) : visible;
    return { destinations: filtered, source: "local" };
  });
}

export async function getDestinationById(
  id: string,
  options: { includeHidden?: boolean } = {}
): Promise<{
  destination: DestinationRecord | null;
  source: "supabase" | "local";
}> {
  const cleanId = id.trim();
  if (!isValidSlugId(cleanId)) {
    return { destination: null, source: "local" };
  }

  const { destinations, source } = await listDestinations("", options);
  const found = destinations.find((d) => d.id === cleanId) || null;
  return { destination: found, source };
}

export interface UpsertDestinationInput {
  id?: string;
  name: string;
  region: string;
  location?: string;
  description: string;
  coordinates: string;
  elevation: string;
  season: string;
  image_url: string;
  category?: string;
  attractions?: string[];
  is_published?: boolean;
  is_visible?: boolean;
}

export async function createOwnerDestination(input: UpsertDestinationInput): Promise<
  | { ok: true; destination: DestinationRecord; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  const name = cleanText(input.name, 100);
  const region = cleanText(input.region, 120);
  const location = cleanText(input.location || region, 120);
  const description = cleanText(input.description, 800);
  const coordinates = cleanText(input.coordinates || "—", 60);
  const elevation = cleanText(input.elevation || "—", 40);
  const season = cleanText(input.season || "Year-Round", 60);
  const imageUrl = cleanText(input.image_url, 400);
  const category = cleanText(input.category || "Curated Destination", 80);

  if (name.length < 2 || region.length < 2 || description.length < 10) {
    return {
      ok: false,
      status: 400,
      error: "Name, region, and a detailed description (min 10 chars) are required.",
    };
  }
  if (!isSafeImageUrlOrPath(imageUrl)) {
    return { ok: false, status: 400, error: "A valid destination photograph URL is required." };
  }

  const slugBase = (input.id || name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 64);
  if (!isValidSlugId(slugBase)) {
    return { ok: false, status: 400, error: "Invalid destination slug identifier." };
  }

  const attractions = Array.isArray(input.attractions)
    ? input.attractions.map((a) => cleanText(a, 100)).filter(Boolean)
    : [];
  const isPublished = input.is_published !== undefined ? Boolean(input.is_published) : true;
  const isVisible = input.is_visible !== undefined ? Boolean(input.is_visible) : true;
  const now = new Date().toISOString();

  const record: DestinationRecord = enrichDestination({
    id: slugBase,
    name,
    region,
    location,
    description,
    highlight: description,
    coordinates,
    elevation,
    season,
    image_url: imageUrl,
    image: imageUrl,
    category,
    attractions,
    is_published: isPublished,
    is_visible: isVisible,
    created_at: now,
    updated_at: now,
  });

  if (isSupabaseWriteConfigured()) {
    const res = await supabaseRest<DbDestinationRow[]>("destinations", {
      method: "POST",
      requireWriteKey: true,
      prefer: "return=representation",
      body: {
        id: record.id,
        name: record.name,
        region: record.region,
        location: record.location,
        description: record.description,
        highlight: record.highlight,
        coordinates: record.coordinates,
        elevation: record.elevation,
        season: record.season,
        image_url: record.image_url,
        category: record.category,
        attractions: record.attractions,
        is_published: record.is_published,
        is_visible: record.is_visible,
        updated_at: now,
      },
    });
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      return { ok: true, destination: mapDbDestRow(res.data[0]), source: "supabase" };
    }
    if (!res.ok && res.status === 409) {
      return { ok: false, status: 409, error: `Destination ID "${record.id}" already exists.` };
    }
  }

  return withDestLock(async () => {
    const items = await readLocalDestinationsStore();
    if (items.some((d) => d.id === record.id)) {
      return { ok: false, status: 409, error: `Destination ID "${record.id}" already exists.` };
    }
    items.push(record);
    await writeLocalDestinationsStore(items);
    return { ok: true, destination: record, source: "local" };
  });
}

export async function updateOwnerDestination(
  id: string,
  patch: Partial<UpsertDestinationInput>
): Promise<
  | { ok: true; destination: DestinationRecord; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  const cleanId = id.trim();
  if (!isValidSlugId(cleanId)) {
    return { ok: false, status: 400, error: "Invalid destination ID." };
  }

  const now = new Date().toISOString();

  if (isSupabaseWriteConfigured()) {
    const { destination: existing } = await getDestinationById(cleanId, { includeHidden: true });
    if (!existing) {
      return { ok: false, status: 404, error: "Destination not found." };
    }

    const updatedImage =
      patch.image_url !== undefined ? cleanText(patch.image_url, 400) : existing.image_url;
    if (!isSafeImageUrlOrPath(updatedImage)) {
      return { ok: false, status: 400, error: "Invalid destination photograph URL." };
    }

    const nextDesc =
      patch.description !== undefined ? cleanText(patch.description, 800) : existing.description;

    const body = {
      name: patch.name !== undefined ? cleanText(patch.name, 100) : existing.name,
      region: patch.region !== undefined ? cleanText(patch.region, 120) : existing.region,
      location: patch.location !== undefined ? cleanText(patch.location, 120) : existing.location,
      description: nextDesc,
      highlight: nextDesc,
      coordinates:
        patch.coordinates !== undefined ? cleanText(patch.coordinates, 60) : existing.coordinates,
      elevation:
        patch.elevation !== undefined ? cleanText(patch.elevation, 40) : existing.elevation,
      season: patch.season !== undefined ? cleanText(patch.season, 60) : existing.season,
      image_url: updatedImage,
      category: patch.category !== undefined ? cleanText(patch.category, 80) : existing.category,
      attractions: Array.isArray(patch.attractions)
        ? patch.attractions.map((a) => cleanText(a, 100)).filter(Boolean)
        : existing.attractions || [],
      is_published:
        patch.is_published !== undefined ? Boolean(patch.is_published) : existing.is_published ?? true,
      is_visible:
        patch.is_visible !== undefined ? Boolean(patch.is_visible) : existing.is_visible ?? true,
      updated_at: now,
    };

    const res = await supabaseRest<DbDestinationRow[]>(
      `destinations?id=eq.${encodeURIComponent(cleanId)}`,
      {
        method: "PATCH",
        requireWriteKey: true,
        prefer: "return=representation",
        body,
      }
    );
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      return { ok: true, destination: mapDbDestRow(res.data[0]), source: "supabase" };
    }
  }

  return withDestLock(async () => {
    const items = await readLocalDestinationsStore();
    const idx = items.findIndex((d) => d.id === cleanId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Destination not found." };
    }

    const existing = items[idx];
    const nextImage =
      patch.image_url !== undefined ? cleanText(patch.image_url, 400) : existing.image_url;
    if (!isSafeImageUrlOrPath(nextImage)) {
      return { ok: false, status: 400, error: "Invalid destination photograph URL." };
    }

    const nextDesc =
      patch.description !== undefined ? cleanText(patch.description, 800) : existing.description;

    const updated = enrichDestination({
      ...existing,
      name: patch.name !== undefined ? cleanText(patch.name, 100) : existing.name,
      region: patch.region !== undefined ? cleanText(patch.region, 120) : existing.region,
      location: patch.location !== undefined ? cleanText(patch.location, 120) : existing.location,
      description: nextDesc,
      highlight: nextDesc,
      coordinates:
        patch.coordinates !== undefined ? cleanText(patch.coordinates, 60) : existing.coordinates,
      elevation:
        patch.elevation !== undefined ? cleanText(patch.elevation, 40) : existing.elevation,
      season: patch.season !== undefined ? cleanText(patch.season, 60) : existing.season,
      image_url: nextImage,
      image: nextImage,
      category: patch.category !== undefined ? cleanText(patch.category, 80) : existing.category,
      attractions: Array.isArray(patch.attractions)
        ? patch.attractions.map((a) => cleanText(a, 100)).filter(Boolean)
        : existing.attractions || [],
      is_published:
        patch.is_published !== undefined ? Boolean(patch.is_published) : existing.is_published ?? true,
      is_visible:
        patch.is_visible !== undefined ? Boolean(patch.is_visible) : existing.is_visible ?? true,
      updated_at: now,
    });

    items[idx] = updated;
    await writeLocalDestinationsStore(items);
    return { ok: true, destination: updated, source: "local" };
  });
}
