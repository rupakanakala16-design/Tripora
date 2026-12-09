import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  calculatePackagePriceSnapshot,
  calculatePaymentAmounts,
  calculateQuotationPriceSnapshot,
  getAdvancePaymentPercent,
} from "./booking-pricing";
import {
  generateAccessToken,
  generateBookingReference,
  isValidIsoDate,
  sanitizeText,
  validateTravellerPayload,
  verifyAccessToken,
} from "./booking-security";
import {
  type AdditionalTraveller,
  type BookingEvent,
  type BookingRecord,
  type BookingStatus,
  type CostBreakdownItem,
  type CustomTripRequest,
  type DemoPaymentMethodId,
  type DemoPaymentOutcome,
  formatPaymentMethodLabel,
  isBookingFullyPaid,
  type OptionalAddon,
  type OwnerBookingRecord,
  type OwnerDashboardMetrics,
  type PackageDeparture,
  type PackagePublishStatus,
  type PaymentAttemptPlan,
  type PaymentAttemptStatus,
  type PaymentPlan,
  type PaymentStatus,
  type PaymentTransactionRecord,
  type PriceSnapshot,
  type PrimaryContact,
  type QuotationAuditEvent,
  type SelectedAddonSnapshot,
  type TravelPackage,
  type TripQuotation,
} from "./booking-types";
import type { ItineraryDay } from "./types";
import {
  getDestinationById,
  isSafeImageUrlOrPath,
  isValidSlugId,
  isValidUuid,
  listDestinations,
} from "./data-service";
import { defaultItineraryGenerator } from "./itinerary";
import { INITIAL_DESTINATIONS } from "./destinations";
import {
  createSeedCustomRequestsAndQuotes,
  createSeedPackages,
} from "./packages-data";
import {
  isSupabaseReadConfigured,
  isSupabaseWriteConfigured,
  supabaseRest,
} from "./supabase";
import {
  DEMO_GATEWAY_OTP,
  DEMO_SESSION_TTL_MS,
  generateDemoPaymentReceiptRef,
  generateDemoTransactionRef,
  signDemoSimulatorToken,
  verifyDemoSimulatorToken,
} from "./demo-gateway";
import {
  createCashfreeSandboxOrder,
  fetchCashfreeSandboxOrder,
  fetchCashfreeSandboxOrderPayments,
  generateCashfreeOrderId,
  getCashfreeSandboxCredentials,
  verifyCashfreeWebhookSignature,
} from "./cashfree";

interface StoredBookingInternal extends BookingRecord {
  access_token_hash: string;
  idempotency_key: string;
  internal_notes?: string;
  rejection_reason?: string | null;
  cancellation_reason?: string | null;
  confirmed_at?: string | null;
  cancelled_at?: string | null;
  history?: BookingEvent[];
}

interface CashfreeWebhookEventRecord {
  id: string;
  event_key: string;
  order_id?: string | null;
  payment_id?: string | null;
  booking_id?: string | null;
  status: string;
  created_at: string;
}

interface LocalBookingStoreData {
  version: number;
  packages: TravelPackage[];
  customRequests: CustomTripRequest[];
  quotations: TripQuotation[];
  bookings: StoredBookingInternal[];
  payments?: PaymentTransactionRecord[];
  webhookEvents?: CashfreeWebhookEventRecord[];
}

const LOCAL_STORE_PATH = path.join(os.tmpdir(), "tripora-booking-store-v1.json");
const CURRENT_STORE_VERSION = 1;

let mutexChain: Promise<unknown> = Promise.resolve();

function withStoreLock<T>(task: () => Promise<T>): Promise<T> {
  const run = mutexChain.then(task, task);
  mutexChain = run.catch(() => undefined);
  return run;
}

function createBookingEvent(input: {
  bookingId: string;
  actorType: "customer" | "owner" | "system";
  eventType: BookingEvent["event_type"];
  summary: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  createdAt?: string;
}): BookingEvent {
  return {
    id: crypto.randomUUID(),
    booking_id: input.bookingId,
    actor_type: input.actorType,
    event_type: input.eventType,
    summary: input.summary,
    previous_status: input.previousStatus ?? null,
    new_status: input.newStatus ?? null,
    created_at: input.createdAt || new Date().toISOString(),
  };
}

function stripSensitiveBookingFields(row: StoredBookingInternal): BookingRecord {
  const safe = { ...row } as Partial<StoredBookingInternal>;
  delete safe.access_token_hash;
  delete safe.idempotency_key;
  delete safe.internal_notes;
  delete safe.rejection_reason;
  delete safe.cancellation_reason;
  delete safe.history;
  const totalAmount = Math.max(0, Math.round(Number(row.total_amount) || 0));
  const amountPaid =
    row.amount_paid !== undefined && row.amount_paid !== null
      ? Math.min(totalAmount, Math.max(0, Math.round(Number(row.amount_paid) || 0)))
      : isBookingFullyPaid(row.payment_status)
        ? totalAmount
        : 0;
  const remainingBalance =
    row.remaining_balance !== undefined && row.remaining_balance !== null
      ? Math.max(0, Math.round(Number(row.remaining_balance) || 0))
      : Math.max(0, totalAmount - amountPaid);
  const advancePercent = getAdvancePaymentPercent(row.advance_percent);
  const plan: PaymentPlan = row.payment_plan === "advance" ? "advance" : "full";
  const payableNow =
    row.amount_payable_now !== undefined && row.amount_payable_now !== null
      ? Math.max(0, Math.round(Number(row.amount_payable_now) || 0))
      : calculatePaymentAmounts({
          totalAmount,
          amountPaid,
          requestedPlan: plan,
          advancePercent,
        }).amountPayableNow;

  return {
    ...(safe as BookingRecord),
    payment_plan: plan,
    advance_percent: advancePercent,
    amount_paid: amountPaid,
    remaining_balance: remainingBalance,
    amount_payable_now: payableNow,
  };
}

async function readLocalStore(): Promise<LocalBookingStoreData> {
  try {
    const raw = await fs.readFile(LOCAL_STORE_PATH, "utf8");
    const parsed = JSON.parse(raw) as LocalBookingStoreData;
    if (
      parsed &&
      parsed.version === CURRENT_STORE_VERSION &&
      Array.isArray(parsed.packages) &&
      Array.isArray(parsed.customRequests) &&
      Array.isArray(parsed.quotations) &&
      Array.isArray(parsed.bookings)
    ) {
      return {
        ...parsed,
        payments: Array.isArray(parsed.payments) ? parsed.payments : [],
        webhookEvents: Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [],
      };
    }
  } catch {
    // Store missing or unreadable; initialize fresh seeded store
  }

  const { requests, quotations } = createSeedCustomRequestsAndQuotes();
  const initial: LocalBookingStoreData = {
    version: CURRENT_STORE_VERSION,
    packages: createSeedPackages(),
    customRequests: requests,
    quotations,
    bookings: [],
    payments: [],
    webhookEvents: [],
  };
  await writeLocalStore(initial);
  return initial;
}

async function writeLocalStore(store: LocalBookingStoreData): Promise<void> {
  const tmpFile = `${LOCAL_STORE_PATH}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(tmpFile, JSON.stringify(store, null, 2), "utf8");
  await fs.rename(tmpFile, LOCAL_STORE_PATH);
}

// ============================================================================
// SUPABASE MAPPERS & HELPERS
// ============================================================================
interface DbPackageRow {
  id: string;
  slug: string;
  destination_id: string;
  title: string;
  subtitle: string;
  summary: string;
  duration_days: number;
  duration_nights: number;
  price_per_person: number | string;
  currency: string;
  max_guests_per_booking: number;
  tax_rate_percent: number | string;
  group_discount_threshold: number;
  group_discount_percent: number | string;
  image_url: string;
  gallery_images?: string[];
  accommodation_details?: string;
  transportation_details?: string;
  cancellation_policy?: string;
  inclusions: string[];
  exclusions: string[];
  itinerary: TravelPackage["itinerary"];
  optional_addons: OptionalAddon[];
  publish_status?: PackagePublishStatus;
  is_active: boolean;
}

interface DbDepartureRow {
  id: string;
  package_id: string;
  departure_date: string;
  return_date: string;
  total_slots: number;
  booked_slots: number;
  is_available: boolean;
}

interface DbPaymentRow {
  id: string;
  booking_id: string;
  booking_reference: string;
  provider: string;
  payment_method?: string | null;
  is_demo?: boolean;
  payment_plan?: PaymentAttemptPlan;
  // Existing Supabase columns store Cashfree order_id/cf_payment_id (plus historical records without dropping schema)
  razorpay_order_id: string;
  razorpay_payment_id?: string | null;
  amount_paise: number;
  amount_inr: number | string;
  currency: "INR";
  status: PaymentAttemptStatus;
  signature_verified: boolean;
  failure_code?: string | null;
  failure_reason?: string | null;
  paid_at?: string | null;
  created_at: string;
  updated_at?: string;
}

function mapDbPaymentToRecord(row: DbPaymentRow): PaymentTransactionRecord {
  return {
    id: row.id,
    booking_id: row.booking_id,
    booking_reference: row.booking_reference,
    provider: row.provider,
    payment_method: row.payment_method ?? null,
    is_demo: Boolean(row.is_demo),
    payment_plan: row.payment_plan,
    order_id: row.razorpay_order_id,
    payment_id: row.razorpay_payment_id ?? null,
    amount_paise: Number(row.amount_paise) || 0,
    amount_inr: Math.round(Number(row.amount_inr) || 0),
    currency: row.currency || "INR",
    status: row.status,
    payment_verified: Boolean(row.signature_verified),
    failure_code: row.failure_code ?? null,
    failure_reason: row.failure_reason ?? null,
    paid_at: row.paid_at ?? null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function paymentRecordToDbRow(record: PaymentTransactionRecord): DbPaymentRow {
  return {
    id: record.id,
    booking_id: record.booking_id,
    booking_reference: record.booking_reference,
    provider: record.provider,
    payment_method: record.payment_method ?? null,
    is_demo: Boolean(record.is_demo),
    payment_plan: record.payment_plan || "full",
    razorpay_order_id: record.order_id,
    razorpay_payment_id: record.payment_id ?? null,
    amount_paise: record.amount_paise,
    amount_inr: record.amount_inr,
    currency: record.currency,
    status: record.status,
    signature_verified: record.payment_verified,
    failure_code: record.failure_code ?? null,
    failure_reason: record.failure_reason ?? null,
    paid_at: record.paid_at ?? null,
    created_at: record.created_at,
    updated_at: record.updated_at,
  };
}

interface DbBookingRow {
  id: string;
  booking_reference: string;
  booking_type: "fixed_package" | "custom_trip";
  visitor_id: string;
  user_id?: string | null;
  access_token_hash: string;
  idempotency_key: string;
  destination_id: string;
  destination_name: string;
  destination_image: string;
  package_id?: string | null;
  package_slug?: string | null;
  departure_id?: string | null;
  custom_request_id?: string | null;
  quotation_id?: string | null;
  trip_title: string;
  departure_date: string;
  return_date?: string | null;
  traveller_count: number;
  primary_contact: PrimaryContact;
  additional_travellers: AdditionalTraveller[];
  booking_notes: string;
  selected_addons: SelectedAddonSnapshot[];
  price_snapshot: PriceSnapshot;
  total_amount: number | string;
  currency: "INR";
  booking_status: BookingStatus;
  payment_status: PaymentStatus;
  payment_plan?: PaymentPlan;
  advance_percent?: number | string;
  amount_payable_now?: number | string;
  amount_paid?: number | string;
  remaining_balance?: number | string;
  payment_provider?: string | null;
  razorpay_order_id?: string | null;
  razorpay_payment_id?: string | null;
  razorpay_signature_verified?: boolean;
  paid_at?: string | null;
  payment_failure_reason?: string | null;
  created_at: string;
  updated_at?: string;
}

function mapDbBookingToRecord(
  row: DbBookingRow,
  payments: PaymentTransactionRecord[] = []
): BookingRecord {
  const totalAmount = Math.max(0, Math.round(Number(row.total_amount) || 0));
  const amountPaid =
    row.amount_paid !== undefined && row.amount_paid !== null
      ? Math.min(totalAmount, Math.max(0, Math.round(Number(row.amount_paid) || 0)))
      : isBookingFullyPaid(row.payment_status)
        ? totalAmount
        : 0;
  const remainingBalance =
    row.remaining_balance !== undefined && row.remaining_balance !== null
      ? Math.max(0, Math.round(Number(row.remaining_balance) || 0))
      : Math.max(0, totalAmount - amountPaid);
  const advancePercent = getAdvancePaymentPercent(
    row.advance_percent !== undefined ? Number(row.advance_percent) : undefined
  );
  const plan: PaymentPlan = row.payment_plan === "advance" ? "advance" : "full";
  const payableNow =
    row.amount_payable_now !== undefined && row.amount_payable_now !== null
      ? Math.max(0, Math.round(Number(row.amount_payable_now) || 0))
      : calculatePaymentAmounts({
          totalAmount,
          amountPaid,
          requestedPlan: plan,
          advancePercent,
        }).amountPayableNow;

  return {
    id: row.id,
    booking_reference: row.booking_reference,
    booking_type: row.booking_type,
    visitor_id: row.visitor_id,
    user_id: row.user_id ?? null,
    destination_id: row.destination_id,
    destination_name: row.destination_name,
    destination_image: row.destination_image,
    package_id: row.package_id ?? null,
    package_slug: row.package_slug ?? null,
    departure_id: row.departure_id ?? null,
    custom_request_id: row.custom_request_id ?? null,
    quotation_id: row.quotation_id ?? null,
    trip_title: row.trip_title,
    departure_date: row.departure_date,
    return_date: row.return_date ?? null,
    traveller_count: Number(row.traveller_count),
    primary_contact: row.primary_contact,
    additional_travellers: Array.isArray(row.additional_travellers) ? row.additional_travellers : [],
    booking_notes: row.booking_notes || "",
    selected_addons: Array.isArray(row.selected_addons) ? row.selected_addons : [],
    price_snapshot: row.price_snapshot,
    total_amount: totalAmount,
    currency: row.currency || "INR",
    booking_status: row.booking_status,
    payment_status: row.payment_status,
    payment_plan: plan,
    advance_percent: advancePercent,
    amount_payable_now: payableNow,
    amount_paid: amountPaid,
    remaining_balance: remainingBalance,
    payment_provider: row.payment_provider ?? null,
    gateway_order_id: row.razorpay_order_id ?? null,
    gateway_payment_id: row.razorpay_payment_id ?? null,
    payment_verified: Boolean(row.razorpay_signature_verified),
    paid_at: row.paid_at ?? null,
    payment_failure_reason: row.payment_failure_reason ?? null,
    payments,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

// ============================================================================
// PUBLIC & OWNER CATALOG QUERIES (Fixed Travel Packages)
// ============================================================================
async function ensureSeedPackagesInSupabase(): Promise<boolean> {
  if (!isSupabaseWriteConfigured()) return false;
  try {
    // 1. Ensure destination foreign keys exist cleanly
    const destRows = INITIAL_DESTINATIONS.map((d) => ({
      id: d.id,
      name: d.name,
      region: d.region,
      description: d.description,
      coordinates: d.coordinates,
      elevation: d.elevation,
      season: d.season,
      image_url: d.image_url,
      location: d.location || d.region,
      highlight: d.highlight || "",
      category: d.category || "Destination",
      attractions: d.attractions || [],
      is_published: d.is_published ?? true,
      is_visible: d.is_visible ?? true,
    }));
    await supabaseRest("destinations?on_conflict=id", {
      method: "POST",
      requireWriteKey: true,
      prefer: "resolution=ignore-duplicates",
      body: destRows,
    });

    // 2. Seed published travel packages idempotently by slug
    const seeds = createSeedPackages();
    const pkgBodies = seeds.map((p) => ({
      id: p.id,
      slug: p.slug,
      destination_id: p.destination_id,
      title: p.title,
      subtitle: p.subtitle,
      summary: p.summary,
      duration_days: p.duration_days,
      duration_nights: p.duration_nights,
      price_per_person: p.price_per_person,
      currency: "INR",
      max_guests_per_booking: p.max_guests_per_booking,
      tax_rate_percent: p.tax_rate_percent,
      group_discount_threshold: p.group_discount_threshold,
      group_discount_percent: p.group_discount_percent,
      image_url: p.image_url,
      gallery_images: p.gallery_images,
      accommodation_details: p.accommodation_details || "",
      transportation_details: p.transportation_details || "",
      cancellation_policy: p.cancellation_policy || "",
      inclusions: p.inclusions,
      exclusions: p.exclusions,
      itinerary: p.itinerary,
      optional_addons: p.optional_addons,
      publish_status: p.publish_status || "published",
      is_active: p.is_active,
    }));

    const insertedPkgs = await supabaseRest<Array<{ id: string; slug: string }>>(
      "travel_packages?on_conflict=slug",
      {
        method: "POST",
        requireWriteKey: true,
        prefer: "resolution=ignore-duplicates,return=representation",
        body: pkgBodies,
      }
    );
    if (!insertedPkgs.ok) return false;

    const allPkgs = await supabaseRest<Array<{ id: string; slug: string }>>(
      "travel_packages?select=id,slug",
      { requireWriteKey: true }
    );
    const idBySlug = new Map((allPkgs.data || []).map((r) => [r.slug, r.id]));

    const depBodies: Array<{
      package_id: string;
      departure_date: string;
      return_date: string;
      total_slots: number;
      booked_slots: number;
      is_available: boolean;
    }> = [];
    for (const p of seeds) {
      const realPkgId = idBySlug.get(p.slug);
      if (!realPkgId) continue;
      for (const dep of p.departures) {
        depBodies.push({
          package_id: realPkgId,
          departure_date: dep.departure_date,
          return_date: dep.return_date,
          total_slots: dep.total_slots,
          booked_slots: dep.booked_slots,
          is_available: dep.is_available,
        });
      }
    }
    if (depBodies.length > 0) {
      await supabaseRest("package_departures?on_conflict=package_id,departure_date", {
        method: "POST",
        requireWriteKey: true,
        prefer: "resolution=ignore-duplicates",
        body: depBodies,
      });
    }
    return true;
  } catch {
    return false;
  }
}

export async function listTravelPackages(
  destinationFilter = "",
  options: { includeUnpublished?: boolean } = {}
): Promise<{
  packages: TravelPackage[];
  source: "supabase" | "local";
}> {
  const filter = destinationFilter.trim().toLowerCase();
  const includeUnpublished = Boolean(options.includeUnpublished);

  if (isSupabaseReadConfigured()) {
    const pkgQuery = includeUnpublished
      ? "travel_packages?select=*&order=created_at.asc"
      : "travel_packages?is_active=eq.true&publish_status=eq.published&select=*&order=created_at.asc";

    let [pkgRes, depRes, destData] = await Promise.all([
      supabaseRest<DbPackageRow[]>(pkgQuery, {
        requireWriteKey: includeUnpublished && isSupabaseWriteConfigured(),
      }),
      supabaseRest<DbDepartureRow[]>("package_departures?select=*&order=departure_date.asc"),
      listDestinations("", { includeHidden: includeUnpublished }),
    ]);

    if (
      pkgRes.ok &&
      Array.isArray(pkgRes.data) &&
      pkgRes.data.length === 0 &&
      !includeUnpublished &&
      isSupabaseWriteConfigured()
    ) {
      const seeded = await ensureSeedPackagesInSupabase();
      if (seeded) {
        [pkgRes, depRes, destData] = await Promise.all([
          supabaseRest<DbPackageRow[]>(pkgQuery),
          supabaseRest<DbDepartureRow[]>("package_departures?select=*&order=departure_date.asc"),
          listDestinations("", { includeHidden: false }),
        ]);
      }
    }

    if (pkgRes.ok && Array.isArray(pkgRes.data) && pkgRes.data.length > 0) {
      const departuresByPkg = new Map<string, PackageDeparture[]>();
      for (const dep of depRes.data || []) {
        const list = departuresByPkg.get(dep.package_id) || [];
        list.push(dep);
        departuresByPkg.set(dep.package_id, list);
      }

      const destById = new Map(destData.destinations.map((d) => [d.id, d]));
      const seedFallbackBySlug = new Map(createSeedPackages().map((p) => [p.slug, p]));
      const mapped: TravelPackage[] = pkgRes.data
        .filter((row) => includeUnpublished || destById.has(row.destination_id))
        .map((row) => {
          const destination = destById.get(row.destination_id);
          const seed = seedFallbackBySlug.get(row.slug);
          const publishStatus: PackagePublishStatus =
            row.publish_status || (row.is_active ? "published" : "unpublished");
          return {
            id: row.id,
            slug: row.slug,
            destination_id: row.destination_id,
            destination_name: destination?.name || seed?.destination_name || row.destination_id,
            destination_region: destination?.region || seed?.destination_region || "",
            title: row.title,
            subtitle: row.subtitle || "",
            summary: row.summary,
            duration_days: Number(row.duration_days),
            duration_nights: Number(row.duration_nights),
            price_per_person: Number(row.price_per_person),
            currency: "INR",
            max_guests_per_booking: Number(row.max_guests_per_booking),
            tax_rate_percent: Number(row.tax_rate_percent),
            group_discount_threshold: Number(row.group_discount_threshold),
            group_discount_percent: Number(row.group_discount_percent),
            image_url: row.image_url,
            gallery_images:
              Array.isArray(row.gallery_images) && row.gallery_images.length > 0
                ? row.gallery_images
                : seed?.gallery_images || [row.image_url],
            accommodation_details:
              row.accommodation_details ?? seed?.accommodation_details ?? "",
            transportation_details:
              row.transportation_details ?? seed?.transportation_details ?? "",
            cancellation_policy:
              row.cancellation_policy ?? seed?.cancellation_policy ?? "",
            inclusions: Array.isArray(row.inclusions) ? row.inclusions : [],
            exclusions: Array.isArray(row.exclusions) ? row.exclusions : [],
            itinerary: Array.isArray(row.itinerary) ? row.itinerary : [],
            optional_addons: Array.isArray(row.optional_addons) ? row.optional_addons : [],
            departures: departuresByPkg.get(row.id) || [],
            publish_status: publishStatus,
            is_active: publishStatus === "published",
          };
        });

      const result = filter
        ? mapped.filter(
            (p) =>
              p.destination_id.toLowerCase().includes(filter) ||
              p.destination_name.toLowerCase().includes(filter) ||
              p.title.toLowerCase().includes(filter)
          )
        : mapped;
      return { packages: result, source: "supabase" };
    }
  }

  const destData = await listDestinations("", { includeHidden: includeUnpublished });
  const destById = new Map(destData.destinations.map((d) => [d.id, d]));

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const filteredByPublish = store.packages
      .map((p) => ({
        ...p,
        publish_status: (p.publish_status ||
          (p.is_active ? "published" : "unpublished")) as PackagePublishStatus,
        gallery_images:
          Array.isArray(p.gallery_images) && p.gallery_images.length > 0
            ? p.gallery_images
            : [p.image_url],
        accommodation_details: p.accommodation_details || "",
        transportation_details: p.transportation_details || "",
        cancellation_policy: p.cancellation_policy || "",
      }))
      .filter((p) => {
        if (includeUnpublished) return true;
        return p.publish_status === "published" && p.is_active && destById.has(p.destination_id);
      })
      .map((p) => {
        const d = destById.get(p.destination_id);
        return d
          ? { ...p, destination_name: d.name, destination_region: d.region }
          : p;
      });

    const result = filter
      ? filteredByPublish.filter(
          (p) =>
            p.destination_id.toLowerCase().includes(filter) ||
            p.destination_name.toLowerCase().includes(filter) ||
            p.title.toLowerCase().includes(filter)
        )
      : filteredByPublish;
    return { packages: result, source: "local" };
  });
}

export async function getTravelPackageBySlug(
  slug: string,
  options: { includeUnpublished?: boolean } = {}
): Promise<{
  pkg: TravelPackage | null;
  source: "supabase" | "local";
}> {
  const cleanSlug = slug.trim();
  if (!isValidSlugId(cleanSlug) && !isValidUuid(cleanSlug)) {
    return { pkg: null, source: "local" };
  }

  const { packages, source } = await listTravelPackages("", options);
  const found =
    packages.find((p) => p.slug === cleanSlug || p.id === cleanSlug) || null;
  return { pkg: found, source };
}

// ============================================================================
// CUSTOM TRIP REQUESTS & OWNER QUOTATIONS
// ============================================================================
function generateCustomRequestReference(): string {
  const year = new Date().getUTCFullYear();
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `CTQ-${year}-${suffix}`;
}

function createQuotationEvent(input: {
  requestId: string;
  quotationId?: string | null;
  actorType: "customer" | "owner" | "system";
  eventType: string;
  summary: string;
  previousStatus?: string | null;
  newStatus?: string | null;
  createdAt?: string;
}): QuotationAuditEvent {
  return {
    id: crypto.randomUUID(),
    request_id: input.requestId,
    quotation_id: input.quotationId ?? null,
    actor_type: input.actorType,
    event_type: input.eventType,
    summary: input.summary,
    previous_status: input.previousStatus ?? null,
    new_status: input.newStatus ?? null,
    created_at: input.createdAt || new Date().toISOString(),
  };
}

function isQuotationExpired(q: TripQuotation | null | undefined): boolean {
  if (!q || !q.valid_until) return false;
  if (q.status === "accepted" || q.status === "declined" || q.status === "rejected" || q.status === "withdrawn") {
    return false;
  }
  const ts = new Date(q.valid_until).getTime();
  return Number.isFinite(ts) && ts < Date.now();
}

function normalizeCustomerVisibleRequest(req: CustomTripRequest): CustomTripRequest {
  let quote = req.quotation || null;
  let status = req.status;

  // Never expose unpublished owner drafts to customer view
  if (quote && quote.status === "draft") {
    quote = null;
    if (status === "draft") status = "under_review";
  } else if (quote && isQuotationExpired(quote)) {
    quote = { ...quote, status: "expired" };
    if (status === "sent" || status === "quoted" || status === "change_requested") {
      status = "expired";
    }
  }

  return {
    ...req,
    status,
    quotation: quote,
  };
}

export async function listCustomTripRequests(visitorId: string): Promise<{
  requests: CustomTripRequest[];
  source: "supabase" | "local";
}> {
  if (isSupabaseWriteConfigured()) {
    const [reqRes, quoteRes, eventRes] = await Promise.all([
      supabaseRest<CustomTripRequest[]>(
        `custom_trip_requests?or=(visitor_id.eq.${encodeURIComponent(visitorId)},is_demo_seed.eq.true)&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
      supabaseRest<TripQuotation[]>(
        "trip_quotations?select=*&order=created_at.desc",
        { requireWriteKey: true }
      ),
      supabaseRest<QuotationAuditEvent[]>(
        "quotation_events?select=*&order=created_at.desc",
        { requireWriteKey: true }
      ),
    ]);

    if (reqRes.ok && Array.isArray(reqRes.data) && reqRes.data.length > 0) {
      const quoteByReq = new Map<string, TripQuotation>();
      for (const q of quoteRes.data || []) {
        if (!quoteByReq.has(q.request_id)) {
          quoteByReq.set(q.request_id, q);
        }
      }
      const eventsByReq = new Map<string, QuotationAuditEvent[]>();
      for (const ev of eventRes.data || []) {
        const list = eventsByReq.get(ev.request_id) || [];
        list.push(ev);
        eventsByReq.set(ev.request_id, list);
      }

      const enriched = await Promise.all(
        reqRes.data.map(async (r) => {
          const { destination } = r.destination_id
            ? await getDestinationById(r.destination_id)
            : { destination: null };
          return normalizeCustomerVisibleRequest({
            ...r,
            destination_name:
              destination?.name || r.custom_destination || r.destination_id,
            destination_image: destination?.image_url || "/destinations/dolomites.jpg",
            quotation: quoteByReq.get(r.id) || null,
            events: eventsByReq.get(r.id) || [],
          });
        })
      );
      return { requests: enriched, source: "supabase" };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const quotesByRequest = new Map(store.quotations.map((q) => [q.request_id, q]));
    const visible = store.customRequests
      .filter((r) => r.is_demo_seed || r.visitor_id === visitorId)
      .map((r) =>
        normalizeCustomerVisibleRequest({
          ...r,
          quotation: quotesByRequest.get(r.id) || r.quotation || null,
        })
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { requests: visible, source: "local" };
  });
}

export async function getCustomTripRequestById(
  requestId: string,
  visitorId: string
): Promise<
  | { ok: true; request: CustomTripRequest; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(requestId)) {
    return { ok: false, status: 400, error: "Invalid custom trip request ID." };
  }

  if (isSupabaseWriteConfigured()) {
    const [reqRes, quoteRes, evRes] = await Promise.all([
      supabaseRest<CustomTripRequest[]>(
        `custom_trip_requests?id=eq.${encodeURIComponent(requestId)}&select=*`,
        { requireWriteKey: true }
      ),
      supabaseRest<TripQuotation[]>(
        `trip_quotations?request_id=eq.${encodeURIComponent(requestId)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
      supabaseRest<QuotationAuditEvent[]>(
        `quotation_events?request_id=eq.${encodeURIComponent(requestId)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
    ]);

    if (reqRes.ok && Array.isArray(reqRes.data)) {
      if (reqRes.data.length === 0) {
        return { ok: false, status: 404, error: "Custom trip request not found." };
      }
      const r = reqRes.data[0];
      if (!r.is_demo_seed && r.visitor_id !== visitorId) {
        return {
          ok: false,
          status: 403,
          error: "Access denied. Customers can only view their own requests and quotations.",
        };
      }
      const { destination } = r.destination_id
        ? await getDestinationById(r.destination_id)
        : { destination: null };
      return {
        ok: true,
        request: normalizeCustomerVisibleRequest({
          ...r,
          destination_name: destination?.name || r.custom_destination || r.destination_id,
          destination_image: destination?.image_url || "/destinations/dolomites.jpg",
          quotation: quoteRes.data?.[0] || null,
          events: evRes.data || [],
        }),
        source: "supabase",
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const r = store.customRequests.find((item) => item.id === requestId);
    if (!r) {
      return { ok: false, status: 404, error: "Custom trip request not found." };
    }
    if (!r.is_demo_seed && r.visitor_id !== visitorId) {
      return {
        ok: false,
        status: 403,
        error: "Access denied. Customers can only view their own requests and quotations.",
      };
    }
    const q = store.quotations.find((item) => item.request_id === r.id) || r.quotation || null;
    return {
      ok: true,
      request: normalizeCustomerVisibleRequest({ ...r, quotation: q }),
      source: "local",
    };
  });
}

export async function createCustomTripRequest(input: {
  visitorId: string;
  destinationId: string;
  tripId?: string;
  title?: string;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  travelMood?: string;
  preferredStartDate?: string;
  preferredEndDate?: string;
  daysCount?: number;
  travelersCount?: number;
  accommodationPreference?: string;
  transportPreference?: string;
  activitiesSummary?: string;
  estimatedBudget?: number | null;
  specialNotes?: string;
}): Promise<
  | { ok: true; request: CustomTripRequest; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  if (!isValidSlugId(input.destinationId)) {
    return { ok: false, status: 400, error: "Valid destinationId is required." };
  }

  const { destination } = await getDestinationById(input.destinationId);
  if (!destination) {
    return { ok: false, status: 404, error: "Selected destination was not found." };
  }

  const travelersCount = Number(input.travelersCount || 2);
  if (!Number.isInteger(travelersCount) || travelersCount < 1 || travelersCount > 16) {
    return { ok: false, status: 400, error: "Traveller count must be between 1 and 16." };
  }

  const daysCount = Number(input.daysCount || 3);
  if (!Number.isInteger(daysCount) || daysCount < 1 || daysCount > 30) {
    return { ok: false, status: 400, error: "Trip duration must be between 1 and 30 days." };
  }

  const startDate = input.preferredStartDate?.trim() || "";
  const endDate = input.preferredEndDate?.trim() || "";
  const todayIso = new Date().toISOString().slice(0, 10);

  if (!isValidIsoDate(startDate) || startDate < todayIso) {
    return { ok: false, status: 400, error: "Please choose a valid upcoming preferred start date." };
  }
  if (endDate && (!isValidIsoDate(endDate) || endDate < startDate)) {
    return { ok: false, status: 400, error: "Preferred return date must be on or after the start date." };
  }

  const contactName = sanitizeText(input.contactName || "", 120);
  const contactEmail = sanitizeText(input.contactEmail || "", 160).toLowerCase();
  const contactPhone = sanitizeText(input.contactPhone || "", 24);
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(contactEmail)) {
    return { ok: false, status: 400, error: "Please enter a valid customer email address." };
  }
  if (contactPhone) {
    const digits = contactPhone.replace(/[^0-9]/g, "");
    if (digits.length < 8 || digits.length > 15) {
      return { ok: false, status: 400, error: "Please enter a valid contact phone number (8–15 digits)." };
    }
  }

  const estimatedBudgetRaw =
    input.estimatedBudget !== undefined && input.estimatedBudget !== null && Number(input.estimatedBudget) > 0
      ? Math.round(Number(input.estimatedBudget))
      : null;

  const mood = sanitizeText(input.travelMood, 240) || "Bespoke Luxury Discovery";
  const generatedItinerary = await defaultItineraryGenerator.generate({
    destination,
    travelMood: mood,
  });

  const cleanTitle =
    sanitizeText(input.title, 140) || `${destination.name} Custom Trip Request`;
  const cleanNotes = sanitizeText(input.specialNotes, 600);
  const reqId = crypto.randomUUID();
  const reqRef = generateCustomRequestReference();
  const nowIso = new Date().toISOString();

  const newRequest: CustomTripRequest = {
    id: reqId,
    request_reference: reqRef,
    visitor_id: input.visitorId,
    trip_id: input.tripId && isValidUuid(input.tripId) ? input.tripId : null,
    destination_id: destination.id,
    destination_name: destination.name,
    destination_image: destination.image_url,
    title: cleanTitle,
    contact_name: contactName,
    contact_email: contactEmail,
    contact_phone: contactPhone,
    travel_mood: mood,
    preferred_start_date: startDate,
    preferred_end_date: endDate || startDate,
    days_count: daysCount,
    travelers_count: travelersCount,
    accommodation_preference: sanitizeText(input.accommodationPreference || "", 160),
    transport_preference: sanitizeText(input.transportPreference || "", 160),
    activities_summary: sanitizeText(input.activitiesSummary || "", 400),
    estimated_budget: estimatedBudgetRaw,
    itinerary: generatedItinerary,
    special_notes: cleanNotes,
    status: "submitted",
    owner_approved: false,
    is_demo_seed: false,
    created_at: nowIso,
    quotation: null,
    events: [
      createQuotationEvent({
        requestId: reqId,
        actorType: "customer",
        eventType: "request_submitted",
        summary: `Custom trip request ${reqRef} submitted for ${destination.name} (${daysCount} days, ${travelersCount} travellers).`,
        newStatus: "submitted",
        createdAt: nowIso,
      }),
    ],
  };

  if (isSupabaseWriteConfigured()) {
    const res = await supabaseRest<CustomTripRequest[]>("custom_trip_requests", {
      method: "POST",
      requireWriteKey: true,
      prefer: "return=representation",
      body: {
        id: newRequest.id,
        request_reference: newRequest.request_reference,
        visitor_id: newRequest.visitor_id,
        trip_id: newRequest.trip_id,
        destination_id: newRequest.destination_id,
        title: newRequest.title,
        contact_name: newRequest.contact_name,
        contact_email: newRequest.contact_email,
        contact_phone: newRequest.contact_phone,
        travel_mood: newRequest.travel_mood,
        preferred_start_date: newRequest.preferred_start_date,
        preferred_end_date: newRequest.preferred_end_date,
        days_count: newRequest.days_count,
        travelers_count: newRequest.travelers_count,
        accommodation_preference: newRequest.accommodation_preference,
        transport_preference: newRequest.transport_preference,
        activities_summary: newRequest.activities_summary,
        estimated_budget: newRequest.estimated_budget,
        itinerary: newRequest.itinerary,
        special_notes: newRequest.special_notes,
        status: "submitted",
        owner_approved: false,
        is_demo_seed: false,
      },
    });

    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      await supabaseRest("quotation_events", {
        method: "POST",
        requireWriteKey: true,
        body: {
          request_id: reqId,
          actor_type: "customer",
          event_type: "request_submitted",
          summary: `Custom trip request ${reqRef} submitted.`,
          new_status: "submitted",
        },
      });
      return {
        ok: true,
        request: {
          ...newRequest,
          ...res.data[0],
          destination_name: destination.name,
          destination_image: destination.image_url,
          events: newRequest.events,
        },
        source: "supabase",
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    store.customRequests.unshift(newRequest);
    await writeLocalStore(store);
    return { ok: true, request: newRequest, source: "local" };
  });
}

export async function respondToCustomQuotation(input: {
  requestId: string;
  quotationId: string;
  decision: "accept" | "request_changes" | "decline" | "reject";
  changeMessage?: string;
  visitorId: string;
}): Promise<
  | { ok: true; request: CustomTripRequest; quotation: TripQuotation }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(input.requestId) || !isValidUuid(input.quotationId)) {
    return { ok: false, status: 400, error: "Invalid request or quotation ID." };
  }

  const normalizedDecision =
    input.decision === "reject" ? "decline" : input.decision;
  const cleanMessage = sanitizeText(input.changeMessage || "", 600);

  if (normalizedDecision === "request_changes" && cleanMessage.length < 5) {
    return {
      ok: false,
      status: 400,
      error: "Please describe the changes you would like (minimum 5 characters).",
    };
  }

  if (isSupabaseWriteConfigured()) {
    const [reqRes, quoteRes] = await Promise.all([
      supabaseRest<CustomTripRequest[]>(
        `custom_trip_requests?id=eq.${encodeURIComponent(input.requestId)}&select=*`,
        { requireWriteKey: true }
      ),
      supabaseRest<TripQuotation[]>(
        `trip_quotations?id=eq.${encodeURIComponent(input.quotationId)}&request_id=eq.${encodeURIComponent(input.requestId)}&select=*`,
        { requireWriteKey: true }
      ),
    ]);

    if (
      reqRes.ok &&
      Array.isArray(reqRes.data) &&
      reqRes.data.length > 0 &&
      quoteRes.ok &&
      Array.isArray(quoteRes.data) &&
      quoteRes.data.length > 0
    ) {
      const reqRow = reqRes.data[0];
      const quoteRow = quoteRes.data[0];

      if (!reqRow.is_demo_seed && reqRow.visitor_id !== input.visitorId) {
        return {
          ok: false,
          status: 403,
          error: "Access denied. You can only respond to your own quotations.",
        };
      }
      if (quoteRow.status === "draft" || !quoteRow.owner_approved) {
        return {
          ok: false,
          status: 403,
          error: "This quotation has not been sent by the owner yet.",
        };
      }
      if (quoteRow.status === "declined" || quoteRow.status === "rejected" || quoteRow.status === "withdrawn") {
        return { ok: false, status: 400, error: "Declined or withdrawn quotations cannot be modified or booked." };
      }
      if (quoteRow.status === "expired" || isQuotationExpired(quoteRow)) {
        const now = new Date().toISOString();
        await Promise.all([
          supabaseRest(`trip_quotations?id=eq.${encodeURIComponent(quoteRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: { status: "expired", updated_at: now },
          }),
          supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(reqRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: { status: "expired", updated_at: now },
          }),
        ]);
        return { ok: false, status: 400, error: "This quotation has expired and cannot be accepted." };
      }

      const now = new Date().toISOString();
      if (normalizedDecision === "accept") {
        if (reqRow.status === "booked") {
          return { ok: false, status: 409, error: "This quotation already has an active booking." };
        }
        await Promise.all([
          supabaseRest(`trip_quotations?id=eq.${encodeURIComponent(quoteRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: { status: "accepted", accepted_at: quoteRow.accepted_at || now, updated_at: now },
          }),
          supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(reqRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: { status: "accepted", updated_at: now },
          }),
          supabaseRest("quotation_events", {
            method: "POST",
            requireWriteKey: true,
            body: {
              request_id: reqRow.id,
              quotation_id: quoteRow.id,
              actor_type: "customer",
              event_type: "quotation_accepted",
              summary: `Customer accepted quotation v${quoteRow.version || 1} (₹${quoteRow.agreed_price}).`,
              previous_status: quoteRow.status,
              new_status: "accepted",
            },
          }),
        ]);
        const updatedQuote: TripQuotation = {
          ...quoteRow,
          status: "accepted",
          accepted_at: quoteRow.accepted_at || now,
        };
        return {
          ok: true,
          quotation: updatedQuote,
          request: { ...reqRow, status: "accepted", quotation: updatedQuote },
        };
      }

      if (normalizedDecision === "request_changes") {
        await Promise.all([
          supabaseRest(`trip_quotations?id=eq.${encodeURIComponent(quoteRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: {
              status: "change_requested",
              customer_change_message: cleanMessage,
              updated_at: now,
            },
          }),
          supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(reqRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: {
              status: "change_requested",
              change_request_message: cleanMessage,
              updated_at: now,
            },
          }),
          supabaseRest("quotation_events", {
            method: "POST",
            requireWriteKey: true,
            body: {
              request_id: reqRow.id,
              quotation_id: quoteRow.id,
              actor_type: "customer",
              event_type: "change_requested",
              summary: `Customer requested changes: "${cleanMessage}"`,
              previous_status: quoteRow.status,
              new_status: "change_requested",
            },
          }),
        ]);
        const chgQuote: TripQuotation = {
          ...quoteRow,
          status: "change_requested",
          customer_change_message: cleanMessage,
        };
        return {
          ok: true,
          quotation: chgQuote,
          request: {
            ...reqRow,
            status: "change_requested",
            change_request_message: cleanMessage,
            quotation: chgQuote,
          },
        };
      }

      await Promise.all([
        supabaseRest(`trip_quotations?id=eq.${encodeURIComponent(quoteRow.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: { status: "declined", declined_at: now, updated_at: now },
        }),
        supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(reqRow.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: { status: "declined", updated_at: now },
        }),
        supabaseRest("quotation_events", {
          method: "POST",
          requireWriteKey: true,
          body: {
            request_id: reqRow.id,
            quotation_id: quoteRow.id,
            actor_type: "customer",
            event_type: "quotation_declined",
            summary: "Customer declined the quotation.",
            previous_status: quoteRow.status,
            new_status: "declined",
          },
        }),
      ]);
      const declinedQuote: TripQuotation = { ...quoteRow, status: "declined", declined_at: now };
      return {
        ok: true,
        quotation: declinedQuote,
        request: { ...reqRow, status: "declined", quotation: declinedQuote },
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const reqIdx = store.customRequests.findIndex((r) => r.id === input.requestId);
    const quoteIdx = store.quotations.findIndex(
      (q) => q.id === input.quotationId && q.request_id === input.requestId
    );

    if (reqIdx === -1 || quoteIdx === -1) {
      return { ok: false, status: 404, error: "Custom trip quotation not found." };
    }

    const reqRow = store.customRequests[reqIdx];
    const quoteRow = store.quotations[quoteIdx];

    if (!reqRow.is_demo_seed && reqRow.visitor_id !== input.visitorId) {
      return {
        ok: false,
        status: 403,
        error: "Access denied. Customers can only respond to their own quotations.",
      };
    }

    if (quoteRow.status === "draft" || !quoteRow.owner_approved) {
      return {
        ok: false,
        status: 403,
        error: "This quotation is still a draft and has not been sent by the owner yet.",
      };
    }

    if (
      quoteRow.status === "declined" ||
      quoteRow.status === "rejected" ||
      quoteRow.status === "withdrawn"
    ) {
      return {
        ok: false,
        status: 400,
        error: "Declined or withdrawn quotations cannot be accepted or booked.",
      };
    }

    const now = new Date().toISOString();
    if (quoteRow.status === "expired" || isQuotationExpired(quoteRow)) {
      quoteRow.status = "expired";
      reqRow.status = "expired";
      reqRow.quotation = quoteRow;
      store.quotations[quoteIdx] = quoteRow;
      store.customRequests[reqIdx] = reqRow;
      await writeLocalStore(store);
      return { ok: false, status: 400, error: "This quotation has expired." };
    }

    if (normalizedDecision === "accept") {
      if (reqRow.status === "booked") {
        return { ok: false, status: 409, error: "This quotation has already been booked." };
      }
      const prevStatus = quoteRow.status;
      const updatedQuote: TripQuotation = {
        ...quoteRow,
        status: "accepted",
        accepted_at: quoteRow.accepted_at || now,
      };
      const updatedEvents = [
        createQuotationEvent({
          requestId: reqRow.id,
          quotationId: updatedQuote.id,
          actorType: "customer",
          eventType: "quotation_accepted",
          summary: `Customer accepted quotation v${updatedQuote.version || 1} (₹${updatedQuote.agreed_price}).`,
          previousStatus: prevStatus,
          newStatus: "accepted",
          createdAt: now,
        }),
        ...(reqRow.events || []),
      ];
      const updatedReq: CustomTripRequest = {
        ...reqRow,
        status: "accepted",
        quotation: updatedQuote,
        events: updatedEvents,
      };
      store.quotations[quoteIdx] = updatedQuote;
      store.customRequests[reqIdx] = updatedReq;
      await writeLocalStore(store);
      return { ok: true, request: updatedReq, quotation: updatedQuote };
    }

    if (normalizedDecision === "request_changes") {
      const prevStatus = quoteRow.status;
      const chgQuote: TripQuotation = {
        ...quoteRow,
        status: "change_requested",
        customer_change_message: cleanMessage,
      };
      const updatedEvents = [
        createQuotationEvent({
          requestId: reqRow.id,
          quotationId: chgQuote.id,
          actorType: "customer",
          eventType: "change_requested",
          summary: `Customer requested changes: "${cleanMessage}"`,
          previousStatus: prevStatus,
          newStatus: "change_requested",
          createdAt: now,
        }),
        ...(reqRow.events || []),
      ];
      const chgReq: CustomTripRequest = {
        ...reqRow,
        status: "change_requested",
        change_request_message: cleanMessage,
        quotation: chgQuote,
        events: updatedEvents,
      };
      store.quotations[quoteIdx] = chgQuote;
      store.customRequests[reqIdx] = chgReq;
      await writeLocalStore(store);
      return { ok: true, request: chgReq, quotation: chgQuote };
    }

    const prevStatus = quoteRow.status;
    const declinedQuote: TripQuotation = {
      ...quoteRow,
      status: "declined",
      declined_at: now,
    };
    const updatedEvents = [
      createQuotationEvent({
        requestId: reqRow.id,
        quotationId: declinedQuote.id,
        actorType: "customer",
        eventType: "quotation_declined",
        summary: "Customer declined the quotation.",
        previousStatus: prevStatus,
        newStatus: "declined",
        createdAt: now,
      }),
      ...(reqRow.events || []),
    ];
    const declinedReq: CustomTripRequest = {
      ...reqRow,
      status: "declined",
      quotation: declinedQuote,
      events: updatedEvents,
    };
    store.quotations[quoteIdx] = declinedQuote;
    store.customRequests[reqIdx] = declinedReq;
    await writeLocalStore(store);
    return { ok: true, request: declinedReq, quotation: declinedQuote };
  });
}

// ============================================================================
// BOOKINGS: CREATION, ACCESS VERIFICATION & MANAGEMENT
// ============================================================================
async function insertSupabaseBookingRow(
  rowPayload: Record<string, unknown>
): Promise<{
  ok: boolean;
  status: number;
  data: DbBookingRow[] | null;
  error?: string | null;
}> {
  const firstRes = await supabaseRest<DbBookingRow[]>("bookings", {
    method: "POST",
    requireWriteKey: true,
    prefer: "return=representation",
    body: rowPayload,
  });

  if (firstRes.ok && Array.isArray(firstRes.data) && firstRes.data.length > 0) {
    return { ok: true, status: firstRes.status, data: firstRes.data };
  }

  const errText = String(firstRes.error || "");
  // If user_id does not exist in auth.users (e.g. local session or stale user),
  // retry cleanly with user_id = null; visitor_id + access_token_hash still enforce ownership.
  if (
    rowPayload.user_id &&
    (errText.includes("23503") || errText.includes("bookings_user_id_fkey"))
  ) {
    console.warn("Supabase bookings insert FK fallback (clearing unmatched user_id):", {
      status: firstRes.status,
      booking_reference: rowPayload.booking_reference,
    });
    const retryRes = await supabaseRest<DbBookingRow[]>("bookings", {
      method: "POST",
      requireWriteKey: true,
      prefer: "return=representation",
      body: {
        ...rowPayload,
        user_id: null,
      },
    });
    if (retryRes.ok && Array.isArray(retryRes.data) && retryRes.data.length > 0) {
      return { ok: true, status: retryRes.status, data: retryRes.data };
    }
    console.error("Supabase bookings insert failed after FK retry:", {
      status: retryRes.status,
      error: retryRes.error,
      booking_reference: rowPayload.booking_reference,
    });
    return {
      ok: false,
      status: retryRes.status,
      data: retryRes.data,
      error: retryRes.error,
    };
  }

  console.error("Supabase bookings insert failed:", {
    status: firstRes.status,
    error: firstRes.error,
    booking_reference: rowPayload.booking_reference,
  });
  return {
    ok: false,
    status: firstRes.status,
    data: firstRes.data,
    error: firstRes.error,
  };
}

export interface CreateBookingPayload {
  bookingType: "fixed_package" | "custom_trip";
  visitorId: string;
  userId?: string | null;
  idempotencyKey: string;
  primaryContact: unknown;
  travellerCount: unknown;
  additionalTravellers?: unknown;
  bookingNotes?: unknown;
  selectedAddonIds?: unknown;
  paymentPlan?: PaymentPlan;
  // Fixed package inputs
  packageSlug?: string;
  departureId?: string;
  customReturnDate?: string;
  // Custom trip inputs
  customRequestId?: string;
  quotationId?: string;
  departureDate?: string;
  returnDate?: string;
}

export async function createUnifiedBooking(payload: CreateBookingPayload): Promise<
  | {
      ok: true;
      booking: BookingRecord;
      accessToken: string;
      storage: "supabase" | "local";
    }
  | { ok: false; status: number; error: string; duplicateBookingId?: string }
> {
  const cleanIdempotencyKey = sanitizeText(payload.idempotencyKey, 128);
  if (cleanIdempotencyKey.length < 8) {
    return { ok: false, status: 400, error: "Valid idempotency key is required to submit safely." };
  }

  const travellerCheck = validateTravellerPayload({
    primaryContact: payload.primaryContact,
    travellerCount: payload.travellerCount,
    additionalTravellers: payload.additionalTravellers,
    bookingNotes: payload.bookingNotes,
  });

  if (!travellerCheck.ok) {
    return { ok: false, status: 400, error: travellerCheck.error };
  }

  const selectedAddonIds = Array.isArray(payload.selectedAddonIds)
    ? payload.selectedAddonIds.filter((id): id is string => typeof id === "string")
    : [];

  const { plainToken, tokenHash } = generateAccessToken();
  const bookingId = crypto.randomUUID();
  const bookingRef = generateBookingReference();
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  if (payload.bookingType === "fixed_package") {
    const slug = sanitizeText(payload.packageSlug, 100);
    const depId = sanitizeText(payload.departureId, 100);
    if (!slug || !depId) {
      return { ok: false, status: 400, error: "Please select a travel package and departure date." };
    }

    if (isSupabaseWriteConfigured()) {
      const { pkg, source: pkgSource } = await getTravelPackageBySlug(slug);
      if (pkgSource !== "supabase") {
        console.error(
          "Supabase booking blocked: travel_packages resolved to local fallback despite write configuration.",
          { slug, pkgSource }
        );
        return {
          ok: false,
          status: 503,
          error: "Unable to verify travel package from cloud database. Please try again.",
        };
      }
      if (pkgSource === "supabase") {
      if (!pkg) {
        return { ok: false, status: 404, error: "Selected travel package was not found." };
      }

      if (travellerCheck.travellerCount > pkg.max_guests_per_booking) {
        return {
          ok: false,
          status: 400,
          error: `Maximum ${pkg.max_guests_per_booking} travellers allowed per online package booking.`,
        };
      }

      const existingIdem = await supabaseRest<DbBookingRow[]>(
        `bookings?idempotency_key=eq.${encodeURIComponent(cleanIdempotencyKey)}&select=id,booking_reference`,
        { requireWriteKey: true }
      );
      if (existingIdem.ok && Array.isArray(existingIdem.data) && existingIdem.data.length > 0) {
        return {
          ok: false,
          status: 409,
          error: `Duplicate submission prevented (${existingIdem.data[0].booking_reference}).`,
          duplicateBookingId: existingIdem.data[0].id,
        };
      }

      const dep = pkg.departures.find((d) => d.id === depId);
      if (!dep) {
        return { ok: false, status: 404, error: "Selected departure date was not found." };
      }

      if (!dep.is_available || dep.departure_date < todayIso) {
        return { ok: false, status: 400, error: "Selected departure date is no longer available." };
      }

      const returnDate =
        payload.customReturnDate && isValidIsoDate(payload.customReturnDate) && payload.customReturnDate >= dep.return_date
          ? payload.customReturnDate
          : dep.return_date;

      const { priceSnapshot, selectedAddons } = calculatePackagePriceSnapshot(
        pkg,
        travellerCheck.travellerCount,
        selectedAddonIds
      );

      // Atomic reservation via PostgreSQL RPC
      const reserveRes = await supabaseRest<Array<{ departure_id: string; remaining_slots: number }>>(
        "rpc/reserve_package_departure_slots",
        {
          method: "POST",
          requireWriteKey: true,
          body: {
            p_departure_id: dep.id,
            p_slots: travellerCheck.travellerCount,
          },
        }
      );

      if (!reserveRes.ok || !Array.isArray(reserveRes.data) || reserveRes.data.length === 0) {
        return {
          ok: false,
          status: 409,
          error: "Not enough available seats left on the selected departure date.",
        };
      }

      const requestedPlan: PaymentPlan =
        payload.paymentPlan === "advance" ? "advance" : "full";
      const planBreakdown = calculatePaymentAmounts({
        totalAmount: priceSnapshot.finalAmount,
        amountPaid: 0,
        requestedPlan,
      });

      const insertRes = await insertSupabaseBookingRow({
        id: bookingId,
        booking_reference: bookingRef,
        booking_type: "fixed_package",
        visitor_id: payload.visitorId,
        user_id: payload.userId && isValidUuid(payload.userId) ? payload.userId : null,
        access_token_hash: tokenHash,
        idempotency_key: cleanIdempotencyKey,
        destination_id: pkg.destination_id,
        destination_name: pkg.destination_name,
        destination_image: pkg.image_url,
        package_id: pkg.id,
        package_slug: pkg.slug,
        departure_id: dep.id,
        trip_title: pkg.title,
        departure_date: dep.departure_date,
        return_date: returnDate,
        traveller_count: travellerCheck.travellerCount,
        primary_contact: travellerCheck.primaryContact,
        additional_travellers: travellerCheck.additionalTravellers,
        booking_notes: travellerCheck.bookingNotes,
        selected_addons: selectedAddons,
        price_snapshot: priceSnapshot,
        total_amount: priceSnapshot.finalAmount,
        currency: "INR",
        booking_status: "awaiting_confirmation",
        payment_status: "not_started",
        payment_plan: planBreakdown.effectiveBookingPlan,
        advance_percent: planBreakdown.advancePercent,
        amount_payable_now: planBreakdown.amountPayableNow,
        amount_paid: 0,
        remaining_balance: priceSnapshot.finalAmount,
      });

      if (!insertRes.ok || !Array.isArray(insertRes.data) || insertRes.data.length === 0) {
        await supabaseRest("rpc/release_package_departure_slots", {
          method: "POST",
          requireWriteKey: true,
          body: { p_departure_id: dep.id, p_slots: travellerCheck.travellerCount },
        });
        return { ok: false, status: 500, error: "Could not finalize your booking. Please try again." };
      }

      await supabaseRest("booking_events", {
        method: "POST",
        requireWriteKey: true,
        body: {
          booking_id: bookingId,
          actor_type: "customer",
          event_type: "created",
          summary: `Fixed package booking submitted by ${travellerCheck.primaryContact.fullName} for ${travellerCheck.travellerCount} traveller(s).`,
          new_status: "awaiting_confirmation",
        },
      });

      return {
        ok: true,
        booking: mapDbBookingToRecord(insertRes.data[0]),
        accessToken: plainToken,
        storage: "supabase",
      };
      }
    }

    // Local atomic mutex execution when Supabase env is not configured
    return withStoreLock(async () => {
      const store = await readLocalStore();

      const existingIdem = store.bookings.find((b) => b.idempotency_key === cleanIdempotencyKey);
      if (existingIdem) {
        return {
          ok: false,
          status: 409,
          error: `Duplicate submission blocked. Booking ${existingIdem.booking_reference} was already created.`,
          duplicateBookingId: existingIdem.id,
        };
      }

      const pkg = store.packages.find((p) => p.slug === slug || p.id === slug);
      if (!pkg || !pkg.is_active) {
        return { ok: false, status: 404, error: "Selected travel package was not found." };
      }

      if (travellerCheck.travellerCount > pkg.max_guests_per_booking) {
        return {
          ok: false,
          status: 400,
          error: `Maximum ${pkg.max_guests_per_booking} travellers allowed per online package booking.`,
        };
      }

      const dep = pkg.departures.find((d) => d.id === depId);
      if (!dep) {
        return { ok: false, status: 404, error: "Selected departure date was not found." };
      }

      if (!dep.is_available || dep.departure_date < todayIso) {
        return {
          ok: false,
          status: 400,
          error: "Selected departure date is unavailable or already sold out.",
        };
      }

      const remaining = dep.total_slots - dep.booked_slots;
      if (travellerCheck.travellerCount > remaining) {
        return {
          ok: false,
          status: 409,
          error:
            remaining > 0
              ? `Only ${remaining} spot(s) remain on this departure date.`
              : "This departure date is sold out.",
        };
      }

      const duplicateSameTrip = store.bookings.find(
        (b) =>
          b.visitor_id === payload.visitorId &&
          b.package_id === pkg.id &&
          b.departure_id === dep.id &&
          b.primary_contact.email === travellerCheck.primaryContact.email &&
          b.booking_status !== "cancelled"
      );
      if (duplicateSameTrip) {
        return {
          ok: false,
          status: 409,
          error: `You already have an active booking (${duplicateSameTrip.booking_reference}) for this package and date.`,
          duplicateBookingId: duplicateSameTrip.id,
        };
      }

      const returnDate =
        payload.customReturnDate &&
        isValidIsoDate(payload.customReturnDate) &&
        payload.customReturnDate >= dep.return_date
          ? payload.customReturnDate
          : dep.return_date;

      const { priceSnapshot, selectedAddons } = calculatePackagePriceSnapshot(
        pkg,
        travellerCheck.travellerCount,
        selectedAddonIds
      );

      // Reserve slots atomically under store mutex
      dep.booked_slots += travellerCheck.travellerCount;
      if (dep.booked_slots >= dep.total_slots) {
        dep.is_available = false;
      }

      const requestedPlan: PaymentPlan =
        payload.paymentPlan === "advance" ? "advance" : "full";
      const planBreakdown = calculatePaymentAmounts({
        totalAmount: priceSnapshot.finalAmount,
        amountPaid: 0,
        requestedPlan,
      });

      const record: StoredBookingInternal = {
        id: bookingId,
        booking_reference: bookingRef,
        booking_type: "fixed_package",
        visitor_id: payload.visitorId,
        user_id: payload.userId && isValidUuid(payload.userId) ? payload.userId : null,
        access_token_hash: tokenHash,
        idempotency_key: cleanIdempotencyKey,
        destination_id: pkg.destination_id,
        destination_name: pkg.destination_name,
        destination_image: pkg.image_url,
        package_id: pkg.id,
        package_slug: pkg.slug,
        departure_id: dep.id,
        custom_request_id: null,
        quotation_id: null,
        trip_title: pkg.title,
        departure_date: dep.departure_date,
        return_date: returnDate,
        traveller_count: travellerCheck.travellerCount,
        primary_contact: travellerCheck.primaryContact,
        additional_travellers: travellerCheck.additionalTravellers,
        booking_notes: travellerCheck.bookingNotes,
        selected_addons: selectedAddons,
        price_snapshot: priceSnapshot,
        total_amount: priceSnapshot.finalAmount,
        currency: "INR",
        booking_status: "awaiting_confirmation",
        payment_status: "not_started",
        payment_plan: planBreakdown.effectiveBookingPlan,
        advance_percent: planBreakdown.advancePercent,
        amount_payable_now: planBreakdown.amountPayableNow,
        amount_paid: 0,
        remaining_balance: priceSnapshot.finalAmount,
        internal_notes: "",
        rejection_reason: null,
        cancellation_reason: null,
        confirmed_at: null,
        cancelled_at: null,
        history: [
          createBookingEvent({
            bookingId,
            actorType: "customer",
            eventType: "created",
            summary: `Fixed package reservation submitted by ${travellerCheck.primaryContact.fullName} (${travellerCheck.travellerCount} traveller(s)).`,
            newStatus: "awaiting_confirmation",
            createdAt: nowIso,
          }),
        ],
        payment_provider: null,
        gateway_order_id: null,
        gateway_payment_id: null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      store.bookings.unshift(record);
      await writeLocalStore(store);

      return {
        ok: true,
        booking: stripSensitiveBookingFields(record),
        accessToken: plainToken,
        storage: "local",
      };
    });
  }

  // ==========================================================================
  // CUSTOM TRIP QUOTATION BOOKING
  // ==========================================================================
  const requestId = sanitizeText(payload.customRequestId, 100);
  const quotationId = sanitizeText(payload.quotationId, 100);

  if (!isValidUuid(requestId) || !isValidUuid(quotationId)) {
    return { ok: false, status: 400, error: "Valid custom trip request and quotation reference are required." };
  }

  return withStoreLock(async () => {
    // Handles local store or Supabase-backed custom trip quotation booking verification cleanly
    if (isSupabaseWriteConfigured()) {
      const existingIdem = await supabaseRest<DbBookingRow[]>(
        `bookings?idempotency_key=eq.${encodeURIComponent(cleanIdempotencyKey)}&select=id,booking_reference`,
        { requireWriteKey: true }
      );
      if (existingIdem.ok && Array.isArray(existingIdem.data) && existingIdem.data.length > 0) {
        return {
          ok: false,
          status: 409,
          error: `Duplicate submission blocked (${existingIdem.data[0].booking_reference}).`,
          duplicateBookingId: existingIdem.data[0].id,
        };
      }

      const [reqRes, quoteRes] = await Promise.all([
        supabaseRest<CustomTripRequest[]>(
          `custom_trip_requests?id=eq.${encodeURIComponent(requestId)}&select=*`,
          { requireWriteKey: true }
        ),
        supabaseRest<TripQuotation[]>(
          `trip_quotations?id=eq.${encodeURIComponent(quotationId)}&request_id=eq.${encodeURIComponent(requestId)}&select=*`,
          { requireWriteKey: true }
        ),
      ]);

      if (
        reqRes.ok &&
        Array.isArray(reqRes.data) &&
        reqRes.data.length > 0 &&
        quoteRes.ok &&
        Array.isArray(quoteRes.data) &&
        quoteRes.data.length > 0
      ) {
        const reqRow = reqRes.data[0];
        const quoteRow = quoteRes.data[0];

        if (!reqRow.owner_approved || !quoteRow.owner_approved) {
          return {
            ok: false,
            status: 403,
            error: "Cannot book a custom trip quotation that has not been approved by the owner.",
          };
        }
        if (quoteRow.status !== "accepted") {
          return {
            ok: false,
            status: 400,
            error: "Please review and accept the owner quotation before proceeding to booking.",
          };
        }
        if (reqRow.status === "booked") {
          return {
            ok: false,
            status: 409,
            error: "This accepted quotation has already been booked.",
          };
        }

        const { destination } = await getDestinationById(reqRow.destination_id);
        const startDate =
          payload.departureDate && isValidIsoDate(payload.departureDate) && payload.departureDate >= todayIso
            ? payload.departureDate
            : reqRow.preferred_start_date;
        if (!isValidIsoDate(startDate) || startDate < todayIso) {
          return { ok: false, status: 400, error: "Please select a valid upcoming departure date." };
        }
        const returnDate =
          payload.returnDate && isValidIsoDate(payload.returnDate) && payload.returnDate >= startDate
            ? payload.returnDate
            : reqRow.preferred_end_date >= startDate
              ? reqRow.preferred_end_date
              : startDate;

        const { priceSnapshot, selectedAddons } = calculateQuotationPriceSnapshot(
          quoteRow,
          travellerCheck.travellerCount,
          selectedAddonIds
        );
        const requestedPlan: PaymentPlan =
          payload.paymentPlan === "advance" ? "advance" : "full";
        const planBreakdown = calculatePaymentAmounts({
          totalAmount: priceSnapshot.finalAmount,
          amountPaid: 0,
          requestedPlan,
        });

        const insertRes = await insertSupabaseBookingRow({
          id: bookingId,
          booking_reference: bookingRef,
          booking_type: "custom_trip",
          visitor_id: payload.visitorId,
          user_id: payload.userId && isValidUuid(payload.userId) ? payload.userId : null,
          access_token_hash: tokenHash,
          idempotency_key: cleanIdempotencyKey,
          destination_id: reqRow.destination_id,
          destination_name: destination?.name || reqRow.destination_id,
          destination_image: destination?.image_url || "/destinations/dolomites.jpg",
          custom_request_id: reqRow.id,
          quotation_id: quoteRow.id,
          trip_title: quoteRow.title,
          departure_date: startDate,
          return_date: returnDate,
          traveller_count: travellerCheck.travellerCount,
          primary_contact: travellerCheck.primaryContact,
          additional_travellers: travellerCheck.additionalTravellers,
          booking_notes: travellerCheck.bookingNotes,
          selected_addons: selectedAddons,
          price_snapshot: priceSnapshot,
          total_amount: priceSnapshot.finalAmount,
          currency: "INR",
          booking_status: "awaiting_confirmation",
          payment_status: "not_started",
          payment_plan: planBreakdown.effectiveBookingPlan,
          advance_percent: planBreakdown.advancePercent,
          amount_payable_now: planBreakdown.amountPayableNow,
          amount_paid: 0,
          remaining_balance: priceSnapshot.finalAmount,
        });

        if (!insertRes.ok || !Array.isArray(insertRes.data) || insertRes.data.length === 0) {
          return { ok: false, status: 500, error: "Unable to create custom trip booking." };
        }

        await supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(reqRow.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: { status: "booked", updated_at: nowIso },
        });

        return {
          ok: true,
          booking: mapDbBookingToRecord(insertRes.data[0]),
          accessToken: plainToken,
          storage: "supabase",
        };
      }
    }

    const store = await readLocalStore();
    const existingIdem = store.bookings.find((b) => b.idempotency_key === cleanIdempotencyKey);
    if (existingIdem) {
      return {
        ok: false,
        status: 409,
        error: `Duplicate submission blocked. Booking ${existingIdem.booking_reference} was already created.`,
        duplicateBookingId: existingIdem.id,
      };
    }

    const reqRow = store.customRequests.find((r) => r.id === requestId);
    const quoteRow = store.quotations.find(
      (q) => q.id === quotationId && q.request_id === requestId
    );

    if (!reqRow || !quoteRow) {
      return { ok: false, status: 404, error: "Custom trip request or quotation not found." };
    }

    if (!reqRow.is_demo_seed && reqRow.visitor_id !== payload.visitorId) {
      return { ok: false, status: 403, error: "You do not have access to book this custom trip." };
    }

    if (
      quoteRow.status === "declined" ||
      quoteRow.status === "rejected" ||
      quoteRow.status === "withdrawn"
    ) {
      return {
        ok: false,
        status: 403,
        error: "Declined or withdrawn quotations cannot be booked.",
      };
    }

    if (!reqRow.owner_approved || !quoteRow.owner_approved) {
      return {
        ok: false,
        status: 403,
        error: "Cannot book a custom trip quotation that has not been approved by the owner.",
      };
    }

    if (quoteRow.status !== "accepted") {
      return {
        ok: false,
        status: 400,
        error: "Please accept the owner's quotation before continuing to booking.",
      };
    }

    if (isQuotationExpired(quoteRow) || (quoteRow.valid_until && new Date(quoteRow.valid_until).getTime() < Date.now())) {
      return { ok: false, status: 400, error: "This custom quotation has expired and cannot be booked." };
    }

    const alreadyBooked = store.bookings.find(
      (b) =>
        b.quotation_id === quoteRow.id &&
        b.visitor_id === payload.visitorId &&
        b.booking_status !== "cancelled"
    );
    if (alreadyBooked) {
      return {
        ok: false,
        status: 409,
        error: `This accepted quotation already has booking ${alreadyBooked.booking_reference}.`,
        duplicateBookingId: alreadyBooked.id,
      };
    }

    const startDate =
      payload.departureDate && isValidIsoDate(payload.departureDate) && payload.departureDate >= todayIso
        ? payload.departureDate
        : reqRow.preferred_start_date;
    if (!isValidIsoDate(startDate) || startDate < todayIso) {
      return { ok: false, status: 400, error: "Please choose a valid upcoming travel date." };
    }

    const returnDate =
      payload.returnDate && isValidIsoDate(payload.returnDate) && payload.returnDate >= startDate
        ? payload.returnDate
        : reqRow.preferred_end_date >= startDate
          ? reqRow.preferred_end_date
          : startDate;

    const { priceSnapshot, selectedAddons } = calculateQuotationPriceSnapshot(
      quoteRow,
      travellerCheck.travellerCount,
      selectedAddonIds
    );
    const requestedPlan: PaymentPlan =
      payload.paymentPlan === "advance" ? "advance" : "full";
    const planBreakdown = calculatePaymentAmounts({
      totalAmount: priceSnapshot.finalAmount,
      amountPaid: 0,
      requestedPlan,
    });

    const record: StoredBookingInternal = {
      id: bookingId,
      booking_reference: bookingRef,
      booking_type: "custom_trip",
      visitor_id: payload.visitorId,
      user_id: payload.userId && isValidUuid(payload.userId) ? payload.userId : null,
      access_token_hash: tokenHash,
      idempotency_key: cleanIdempotencyKey,
      destination_id: reqRow.destination_id,
      destination_name: reqRow.destination_name,
      destination_image: reqRow.destination_image,
      package_id: null,
      package_slug: null,
      departure_id: null,
      custom_request_id: reqRow.id,
      quotation_id: quoteRow.id,
      trip_title: quoteRow.title,
      departure_date: startDate,
      return_date: returnDate,
      traveller_count: travellerCheck.travellerCount,
      primary_contact: travellerCheck.primaryContact,
      additional_travellers: travellerCheck.additionalTravellers,
      booking_notes: travellerCheck.bookingNotes,
      selected_addons: selectedAddons,
      price_snapshot: priceSnapshot,
      total_amount: priceSnapshot.finalAmount,
      currency: "INR",
      booking_status: "awaiting_confirmation",
      payment_status: "not_started",
      payment_plan: planBreakdown.effectiveBookingPlan,
      advance_percent: planBreakdown.advancePercent,
      amount_payable_now: planBreakdown.amountPayableNow,
      amount_paid: 0,
      remaining_balance: priceSnapshot.finalAmount,
      internal_notes: "",
      rejection_reason: null,
      cancellation_reason: null,
      confirmed_at: null,
      cancelled_at: null,
      history: [
        createBookingEvent({
          bookingId,
          actorType: "customer",
          eventType: "created",
          summary: `Custom quotation reservation submitted by ${travellerCheck.primaryContact.fullName} (${travellerCheck.travellerCount} traveller(s)).`,
          newStatus: "awaiting_confirmation",
          createdAt: nowIso,
        }),
      ],
      payment_provider: null,
      gateway_order_id: null,
      gateway_payment_id: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    if (!reqRow.is_demo_seed) {
      reqRow.status = "booked";
      reqRow.events = [
        createQuotationEvent({
          requestId: reqRow.id,
          quotationId: quoteRow.id,
          actorType: "customer",
          eventType: "booking_created",
          summary: `Immutable booking ${bookingRef} created from accepted quotation v${quoteRow.version || 1} (₹${priceSnapshot.finalAmount}).`,
          previousStatus: "accepted",
          newStatus: "booked",
          createdAt: nowIso,
        }),
        ...(reqRow.events || []),
      ];
    }
    store.bookings.unshift(record);
    await writeLocalStore(store);

    return {
      ok: true,
      booking: stripSensitiveBookingFields(record),
      accessToken: plainToken,
      storage: "local",
    };
  });
}

function isBookingReference(value: string): boolean {
  return /^TRP-\d{4}-[A-Z0-9]{4,12}$/i.test(value.trim());
}

function resolveBookingLookup(bookingIdentifier: string): {
  cleanId: string;
  supabaseFilter: string;
  isReference: boolean;
} | null {
  const clean = (bookingIdentifier || "").trim();
  if (isBookingReference(clean)) {
    const upper = clean.toUpperCase();
    return {
      cleanId: upper,
      supabaseFilter: `booking_reference=eq.${encodeURIComponent(upper)}`,
      isReference: true,
    };
  }
  if (isValidUuid(clean)) {
    return {
      cleanId: clean,
      supabaseFilter: `id=eq.${encodeURIComponent(clean)}`,
      isReference: false,
    };
  }
  return null;
}

function isBookingOwner(
  row: { visitor_id: string; user_id?: string | null; access_token_hash: string },
  input: { visitorId: string; userId?: string | null; accessToken?: string | null }
): boolean {
  if (row.visitor_id === input.visitorId) return true;
  if (input.userId && isValidUuid(input.userId) && row.user_id === input.userId) return true;
  return verifyAccessToken(input.accessToken, row.access_token_hash);
}

export async function listBookingsForVisitor(
  visitorId: string,
  userId?: string | null
): Promise<{
  bookings: BookingRecord[];
  storage: "supabase" | "local";
}> {
  const hasValidUser = Boolean(userId && isValidUuid(userId));
  const readLocalMatches = async (): Promise<BookingRecord[]> =>
    withStoreLock(async () => {
      const store = await readLocalStore();
      return store.bookings
        .filter(
          (b) =>
            b.visitor_id === visitorId ||
            (hasValidUser && b.user_id === userId)
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(stripSensitiveBookingFields);
    });

  if (isSupabaseWriteConfigured()) {
    const visitorFilter = hasValidUser
      ? `or=(visitor_id.eq.${encodeURIComponent(visitorId)},user_id.eq.${encodeURIComponent(userId as string)})`
      : `visitor_id=eq.${encodeURIComponent(visitorId)}`;
    const res = await supabaseRest<DbBookingRow[]>(
      `bookings?${visitorFilter}&select=id,booking_reference,booking_type,visitor_id,user_id,destination_id,destination_name,destination_image,package_id,package_slug,departure_id,custom_request_id,quotation_id,trip_title,departure_date,return_date,traveller_count,primary_contact,additional_travellers,booking_notes,selected_addons,price_snapshot,total_amount,currency,booking_status,payment_status,payment_plan,advance_percent,amount_payable_now,amount_paid,remaining_balance,payment_provider,razorpay_order_id,razorpay_payment_id,razorpay_signature_verified,paid_at,payment_failure_reason,created_at,updated_at&order=created_at.desc`,
      { requireWriteKey: true }
    );
    if (res.ok && Array.isArray(res.data)) {
      const dbRows = res.data.map((row) => mapDbBookingToRecord(row));
      const localRows = await readLocalMatches();
      if (localRows.length === 0) {
        return { bookings: dbRows, storage: "supabase" };
      }
      const seenIds = new Set(dbRows.map((b) => b.id));
      const merged = [
        ...dbRows,
        ...localRows.filter((b) => !seenIds.has(b.id)),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at));
      return {
        bookings: merged,
        storage: dbRows.length > 0 ? "supabase" : "local",
      };
    }
  }

  return { bookings: await readLocalMatches(), storage: "local" };
}

export async function getAuthorizedBookingById(input: {
  bookingId: string;
  visitorId: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<
  | { ok: true; booking: BookingRecord; storage: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  const lookup = resolveBookingLookup(input.bookingId);
  if (!lookup) {
    return { ok: false, status: 400, error: "Invalid booking identifier." };
  }

  if (isSupabaseWriteConfigured()) {
    const res = await supabaseRest<DbBookingRow[]>(
      `bookings?${lookup.supabaseFilter}&select=*`,
      { requireWriteKey: true }
    );
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const row = res.data[0];
      if (!isBookingOwner(row, input)) {
        return {
          ok: false,
          status: 403,
          error: "Access denied. Valid booking access token or matching guest session required.",
        };
      }
      const pRes = await supabaseRest<DbPaymentRow[]>(
        `booking_payments?booking_id=eq.${encodeURIComponent(row.id)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      );
      const payments =
        pRes.ok && Array.isArray(pRes.data) ? pRes.data.map(mapDbPaymentToRecord) : [];
      return { ok: true, booking: mapDbBookingToRecord(row, payments), storage: "supabase" };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const found = store.bookings.find((b) =>
      lookup.isReference
        ? b.booking_reference.toUpperCase() === lookup.cleanId
        : b.id === lookup.cleanId
    );
    if (!found) {
      return { ok: false, status: 404, error: "Booking not found." };
    }

    if (!isBookingOwner(found, input)) {
      return {
        ok: false,
        status: 403,
        error: "Access denied. Valid booking access token or matching guest session required.",
      };
    }

    const payments = (store.payments || [])
      .filter((p) => p.booking_id === found.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const safe = stripSensitiveBookingFields(found);
    return { ok: true, booking: { ...safe, payments }, storage: "local" };
  });
}

export async function lookupBookingByReferenceAndEmail(input: {
  bookingReference: string;
  email: string;
}): Promise<
  | { ok: true; booking: BookingRecord; accessToken: string }
  | { ok: false; status: number; error: string }
> {
  const ref = sanitizeText(input.bookingReference, 40).toUpperCase();
  const email = sanitizeText(input.email, 160).toLowerCase();

  if (!ref || !email) {
    return {
      ok: false,
      status: 400,
      error: "Both booking reference and primary traveller email are required.",
    };
  }

  const { plainToken, tokenHash } = generateAccessToken();

  if (isSupabaseWriteConfigured()) {
    const res = await supabaseRest<DbBookingRow[]>(
      `bookings?booking_reference=eq.${encodeURIComponent(ref)}&select=*`,
      { requireWriteKey: true }
    );
    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      const row = res.data[0];
      if (row.primary_contact.email.toLowerCase() !== email) {
        return {
          ok: false,
          status: 404,
          error: "No matching booking found for that reference number and email address.",
        };
      }
      await supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        requireWriteKey: true,
        body: { access_token_hash: tokenHash },
      });
      return { ok: true, booking: mapDbBookingToRecord(row), accessToken: plainToken };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const row = store.bookings.find(
      (b) =>
        b.booking_reference.toUpperCase() === ref &&
        b.primary_contact.email.toLowerCase() === email
    );

    if (!row) {
      return {
        ok: false,
        status: 404,
        error: "No matching booking found for that reference number and email address.",
      };
    }

    row.access_token_hash = tokenHash;
    await writeLocalStore(store);

    return {
      ok: true,
      booking: stripSensitiveBookingFields(row),
      accessToken: plainToken,
    };
  });
}

export async function cancelAuthorizedBooking(input: {
  bookingId: string;
  visitorId: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<
  | { ok: true; booking: BookingRecord }
  | { ok: false; status: number; error: string }
> {
  const lookup = resolveBookingLookup(input.bookingId);
  if (!lookup) {
    return { ok: false, status: 400, error: "Invalid booking identifier." };
  }

  if (isSupabaseWriteConfigured()) {
    const authCheck = await getAuthorizedBookingById(input);
    if (!authCheck.ok) return authCheck;
    const existing = authCheck.booking;
    if (existing.booking_status === "cancelled") {
      return { ok: true, booking: existing };
    }

    if (authCheck.storage === "supabase") {
      const now = new Date().toISOString();
      const patchRes = await supabaseRest<DbBookingRow[]>(
        `bookings?id=eq.${encodeURIComponent(existing.id)}`,
        {
          method: "PATCH",
          requireWriteKey: true,
          prefer: "return=representation",
          body: { booking_status: "cancelled", updated_at: now },
        }
      );

      if (patchRes.ok && Array.isArray(patchRes.data) && patchRes.data.length > 0) {
        if (existing.booking_type === "fixed_package" && existing.departure_id) {
          await supabaseRest("rpc/release_package_departure_slots", {
            method: "POST",
            requireWriteKey: true,
            body: { p_departure_id: existing.departure_id, p_slots: existing.traveller_count },
          });
        }
        return { ok: true, booking: mapDbBookingToRecord(patchRes.data[0]) };
      }
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const row = store.bookings.find((b) =>
      lookup.isReference
        ? b.booking_reference.toUpperCase() === lookup.cleanId
        : b.id === lookup.cleanId
    );
    if (!row) {
      return { ok: false, status: 404, error: "Booking not found." };
    }

    if (!isBookingOwner(row, input)) {
      return { ok: false, status: 403, error: "Access denied for cancelling this booking." };
    }

    if (row.booking_status !== "cancelled") {
      const prevStatus = row.booking_status;
      const now = new Date().toISOString();
      row.booking_status = "cancelled";
      row.cancelled_at = now;
      row.cancellation_reason = "Cancelled by customer";
      row.updated_at = now;
      row.history = [
        createBookingEvent({
          bookingId: row.id,
          actorType: "customer",
          eventType: "cancelled",
          summary: "Reservation cancelled by customer.",
          previousStatus: prevStatus,
          newStatus: "cancelled",
          createdAt: now,
        }),
        ...(row.history || []),
      ];

      if (row.booking_type === "fixed_package" && row.package_id && row.departure_id) {
        const pkg = store.packages.find((p) => p.id === row.package_id);
        const dep = pkg?.departures.find((d) => d.id === row.departure_id);
        if (dep) {
          dep.booked_slots = Math.max(0, dep.booked_slots - row.traveller_count);
          dep.is_available = dep.booked_slots < dep.total_slots;
        }
      }

      if (row.booking_type === "custom_trip" && row.custom_request_id) {
        const req = store.customRequests.find((r) => r.id === row.custom_request_id);
        if (req && !req.is_demo_seed && req.status === "booked") {
          req.status = "accepted";
        }
      }

      await writeLocalStore(store);
    }

    return { ok: true, booking: stripSensitiveBookingFields(row) };
  });
}


// ============================================================================
// OWNER BOOKING MANAGEMENT OPERATIONS (Server-Side Only)
// ============================================================================
export interface OwnerBookingsFilter {
  q?: string;
  destination?: string;
  bookingType?: string;
  bookingStatus?: string;
  paymentStatus?: string;
  sort?: "newest" | "oldest" | "travel_asc" | "travel_desc";
}

interface DbOwnerBookingRow extends DbBookingRow {
  internal_notes?: string;
  rejection_reason?: string | null;
  cancellation_reason?: string | null;
  confirmed_at?: string | null;
  cancelled_at?: string | null;
}

function mapStoredToOwnerBooking(
  row: StoredBookingInternal,
  itinerary: ItineraryDay[] = [],
  payments: PaymentTransactionRecord[] = []
): OwnerBookingRecord {
  const base = stripSensitiveBookingFields(row);
  return {
    ...base,
    payments,
    internal_notes: row.internal_notes || "",
    rejection_reason: row.rejection_reason ?? null,
    cancellation_reason: row.cancellation_reason ?? null,
    confirmed_at: row.confirmed_at ?? null,
    cancelled_at: row.cancelled_at ?? null,
    itinerary,
    history: [...(row.history || [])].sort((a, b) =>
      b.created_at.localeCompare(a.created_at)
    ),
  };
}

function mapDbToOwnerBooking(
  row: DbOwnerBookingRow,
  itinerary: ItineraryDay[] = [],
  history: BookingEvent[] = [],
  payments: PaymentTransactionRecord[] = []
): OwnerBookingRecord {
  return {
    ...mapDbBookingToRecord(row, payments),
    internal_notes: row.internal_notes || "",
    rejection_reason: row.rejection_reason ?? null,
    cancellation_reason: row.cancellation_reason ?? null,
    confirmed_at: row.confirmed_at ?? null,
    cancelled_at: row.cancelled_at ?? null,
    itinerary,
    history,
  };
}

function computeMetricsFromRows(
  bookings: Array<{ booking_status: BookingStatus; payment_status: PaymentStatus }>,
  customRequests: Array<{ status: string; owner_approved: boolean }>,
  payments: PaymentTransactionRecord[] = []
): OwnerDashboardMetrics {
  let pendingBookings = 0;
  let confirmedBookings = 0;
  let rejectedBookings = 0;
  let cancelledBookings = 0;
  let paymentsVerified = 0;
  let pendingPayments = 0;

  for (const b of bookings) {
    if (b.booking_status === "pending" || b.booking_status === "awaiting_confirmation") {
      pendingBookings++;
    } else if (b.booking_status === "confirmed") {
      confirmedBookings++;
    } else if (b.booking_status === "rejected") {
      rejectedBookings++;
    } else if (b.booking_status === "cancelled") {
      cancelledBookings++;
    }

    if (isBookingFullyPaid(b.payment_status)) {
      paymentsVerified++;
    } else if (
      b.payment_status === "not_started" ||
      b.payment_status === "pending" ||
      b.payment_status === "partially_paid"
    ) {
      pendingPayments++;
    }
  }

  let realRevenueInr = 0;
  let demoTransactionsCount = 0;
  let demoVolumeInr = 0;

  for (const p of payments) {
    const isDemo = Boolean(p.is_demo || p.provider === "demo_mode");
    const amt = Math.max(0, Math.round(Number(p.amount_inr) || 0));
    if (isDemo) {
      demoTransactionsCount++;
      if (p.status === "verified") {
        demoVolumeInr += amt;
      }
    } else if (p.status === "verified") {
      realRevenueInr += amt;
    }
  }

  const pendingCustomRequests = customRequests.filter(
    (r) => !r.owner_approved || r.status === "submitted" || r.status === "under_review"
  ).length;

  return {
    totalBookings: bookings.length,
    pendingBookings,
    confirmedBookings,
    rejectedBookings,
    cancelledBookings,
    customTripRequests: customRequests.length,
    pendingCustomRequests,
    paymentsVerified,
    pendingPayments,
    realRevenueInr,
    demoTransactionsCount,
    demoVolumeInr,
  };
}

function applyBookingFiltersAndSort(
  rows: OwnerBookingRecord[],
  filters: OwnerBookingsFilter
): OwnerBookingRecord[] {
  const q = (filters.q || "").trim().toLowerCase();
  const destFilter = (filters.destination || "").trim().toLowerCase();
  const typeFilter = (filters.bookingType || "").trim();
  const statusFilter = (filters.bookingStatus || "").trim();
  const paymentFilter = (filters.paymentStatus || "").trim();

  const filtered = rows.filter((b) => {
    if (q) {
      const refMatch = b.booking_reference.toLowerCase().includes(q);
      const nameMatch = b.primary_contact.fullName.toLowerCase().includes(q);
      const emailMatch = b.primary_contact.email.toLowerCase().includes(q);
      const titleMatch = b.trip_title.toLowerCase().includes(q);
      if (!refMatch && !nameMatch && !emailMatch && !titleMatch) return false;
    }

    if (destFilter && destFilter !== "all") {
      const matchId = b.destination_id.toLowerCase() === destFilter;
      const matchName = b.destination_name.toLowerCase().includes(destFilter);
      if (!matchId && !matchName) return false;
    }

    if (typeFilter && typeFilter !== "all" && b.booking_type !== typeFilter) {
      return false;
    }

    if (statusFilter && statusFilter !== "all" && b.booking_status !== statusFilter) {
      return false;
    }

    if (paymentFilter && paymentFilter !== "all") {
      if (paymentFilter === "paid" || paymentFilter === "verified") {
        if (!isBookingFullyPaid(b.payment_status)) return false;
      } else if (b.payment_status !== paymentFilter) {
        return false;
      }
    }

    return true;
  });

  const sortMode = filters.sort || "newest";
  return [...filtered].sort((a, b) => {
    switch (sortMode) {
      case "oldest":
        return a.created_at.localeCompare(b.created_at);
      case "travel_asc":
        return a.departure_date.localeCompare(b.departure_date);
      case "travel_desc":
        return b.departure_date.localeCompare(a.departure_date);
      case "newest":
      default:
        return b.created_at.localeCompare(a.created_at);
    }
  });
}

export async function listOwnerBookings(
  filters: OwnerBookingsFilter = {}
): Promise<{ bookings: OwnerBookingRecord[]; source: "supabase" | "local" }> {
  if (isSupabaseWriteConfigured()) {
    const res = await supabaseRest<DbOwnerBookingRow[]>(
      "bookings?select=id,booking_reference,booking_type,visitor_id,user_id,destination_id,destination_name,destination_image,package_id,package_slug,departure_id,custom_request_id,quotation_id,trip_title,departure_date,return_date,traveller_count,primary_contact,additional_travellers,booking_notes,selected_addons,price_snapshot,total_amount,currency,booking_status,payment_status,payment_plan,advance_percent,amount_payable_now,amount_paid,remaining_balance,internal_notes,rejection_reason,cancellation_reason,confirmed_at,cancelled_at,payment_provider,razorpay_order_id,razorpay_payment_id,razorpay_signature_verified,paid_at,payment_failure_reason,created_at,updated_at&order=created_at.desc",
      { requireWriteKey: true }
    );
    if (res.ok && Array.isArray(res.data)) {
      const mapped = res.data.map((r) => mapDbToOwnerBooking(r));
      return {
        bookings: applyBookingFiltersAndSort(mapped, filters),
        source: "supabase",
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const paymentsList = store.payments || [];
    const mapped = store.bookings.map((r) => {
      const pList = paymentsList
        .filter((p) => p.booking_id === r.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return mapStoredToOwnerBooking(r, [], pList);
    });
    return {
      bookings: applyBookingFiltersAndSort(mapped, filters),
      source: "local",
    };
  });
}

export async function getOwnerDashboardOverview(): Promise<{
  metrics: OwnerDashboardMetrics;
  recentBookings: OwnerBookingRecord[];
  recentCustomRequests: CustomTripRequest[];
  recentDemoTransactions: PaymentTransactionRecord[];
  source: "supabase" | "local";
}> {
  const [{ bookings, source }, customRequests, allPayments] = await Promise.all([
    listOwnerBookings({ sort: "newest" }),
    listAllCustomRequestsForOwner(),
    (async (): Promise<PaymentTransactionRecord[]> => {
      if (isSupabaseWriteConfigured()) {
        const pRes = await supabaseRest<DbPaymentRow[]>(
          "booking_payments?select=*&order=created_at.desc&limit=100",
          { requireWriteKey: true }
        );
        if (pRes.ok && Array.isArray(pRes.data)) {
          return pRes.data.map(mapDbPaymentToRecord);
        }
      }
      return withStoreLock(async () => {
        const store = await readLocalStore();
        return [...(store.payments || [])].sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        );
      });
    })(),
  ]);

  const metrics = computeMetricsFromRows(bookings, customRequests.requests, allPayments);
  const recentDemoTransactions = allPayments
    .filter((p) => Boolean(p.is_demo || p.provider === "demo_mode"))
    .slice(0, 15);

  return {
    metrics,
    recentBookings: bookings.slice(0, 6),
    recentCustomRequests: customRequests.requests.slice(0, 5),
    recentDemoTransactions,
    source: source === "supabase" ? "supabase" : customRequests.source,
  };
}

export async function getOwnerBookingDetails(bookingId: string): Promise<
  | { ok: true; booking: OwnerBookingRecord; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(bookingId)) {
    return { ok: false, status: 400, error: "Invalid booking ID." };
  }

  if (isSupabaseWriteConfigured()) {
    const [bRes, eRes, pRes, pkgRes] = await Promise.all([
      supabaseRest<DbOwnerBookingRow[]>(
        `bookings?id=eq.${encodeURIComponent(bookingId)}&select=id,booking_reference,booking_type,visitor_id,user_id,destination_id,destination_name,destination_image,package_id,package_slug,departure_id,custom_request_id,quotation_id,trip_title,departure_date,return_date,traveller_count,primary_contact,additional_travellers,booking_notes,selected_addons,price_snapshot,total_amount,currency,booking_status,payment_status,payment_plan,advance_percent,amount_payable_now,amount_paid,remaining_balance,internal_notes,rejection_reason,cancellation_reason,confirmed_at,cancelled_at,payment_provider,razorpay_order_id,razorpay_payment_id,razorpay_signature_verified,paid_at,payment_failure_reason,created_at,updated_at`,
        { requireWriteKey: true }
      ),
      supabaseRest<BookingEvent[]>(
        `booking_events?booking_id=eq.${encodeURIComponent(bookingId)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
      supabaseRest<DbPaymentRow[]>(
        `booking_payments?booking_id=eq.${encodeURIComponent(bookingId)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
      listTravelPackages(),
    ]);

    if (bRes.ok && Array.isArray(bRes.data)) {
      if (bRes.data.length === 0) {
        return { ok: false, status: 404, error: "Booking not found." };
      }
      const row = bRes.data[0];
      let itinerary: ItineraryDay[] = [];
      if (row.booking_type === "fixed_package") {
        const matchedPkg = pkgRes.packages.find(
          (p) => p.id === row.package_id || p.slug === row.package_slug
        );
        itinerary = matchedPkg?.itinerary || [];
      } else if (row.custom_request_id) {
        const reqRes = await supabaseRest<CustomTripRequest[]>(
          `custom_trip_requests?id=eq.${encodeURIComponent(row.custom_request_id)}&select=itinerary`,
          { requireWriteKey: true }
        );
        itinerary = reqRes.data?.[0]?.itinerary?.days || [];
      }
      return {
        ok: true,
        booking: mapDbToOwnerBooking(
          row,
          itinerary,
          eRes.data || [],
          (pRes.data || []).map(mapDbPaymentToRecord)
        ),
        source: "supabase",
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const row = store.bookings.find((b) => b.id === bookingId);
    if (!row) {
      return { ok: false, status: 404, error: "Booking not found." };
    }

    let itinerary: ItineraryDay[] = [];
    if (row.booking_type === "fixed_package") {
      const pkg = store.packages.find(
        (p) => p.id === row.package_id || p.slug === row.package_slug
      );
      itinerary = pkg?.itinerary || [];
    } else if (row.custom_request_id) {
      const req = store.customRequests.find((r) => r.id === row.custom_request_id);
      itinerary = req?.itinerary?.days || [];
    }

    const payments = (store.payments || [])
      .filter((p) => p.booking_id === row.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      ok: true,
      booking: mapStoredToOwnerBooking(row, itinerary, payments),
      source: "local",
    };
  });
}

export async function performOwnerBookingAction(input: {
  bookingId: string;
  action: "confirm" | "reject" | "cancel" | "update_notes";
  reason?: string;
  internalNotes?: string;
}): Promise<
  | { ok: true; booking: OwnerBookingRecord }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(input.bookingId)) {
    return { ok: false, status: 400, error: "Invalid booking ID." };
  }

  const now = new Date().toISOString();
  const cleanReason = sanitizeText(input.reason || "", 400);
  const cleanNotes = sanitizeText(input.internalNotes || "", 2000);

  if (isSupabaseWriteConfigured()) {
    const current = await getOwnerBookingDetails(input.bookingId);
    if (!current.ok) return current;
    const row = current.booking;

    if (input.action === "update_notes") {
      await supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        requireWriteKey: true,
        body: { internal_notes: cleanNotes, updated_at: now },
      });
      await supabaseRest("booking_events", {
        method: "POST",
        requireWriteKey: true,
        body: {
          booking_id: row.id,
          actor_type: "owner",
          event_type: "note_added",
          summary: cleanNotes ? `Internal note updated by owner.` : "Internal notes cleared by owner.",
        },
      });
      const refreshed = await getOwnerBookingDetails(row.id);
      return refreshed.ok ? { ok: true, booking: refreshed.booking } : refreshed;
    }

    if (input.action === "confirm") {
      if (row.booking_status !== "pending" && row.booking_status !== "awaiting_confirmation") {
        return {
          ok: false,
          status: 400,
          error: `Only pending reservations can be confirmed (current status: ${row.booking_status}).`,
        };
      }
      await supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        requireWriteKey: true,
        body: { booking_status: "confirmed", confirmed_at: now, updated_at: now },
      });
      await supabaseRest("booking_events", {
        method: "POST",
        requireWriteKey: true,
        body: {
          booking_id: row.id,
          actor_type: "owner",
          event_type: "confirmed",
          summary: cleanNotes ? `Booking confirmed by owner (${cleanNotes})` : "Booking confirmed by owner.",
          previous_status: row.booking_status,
          new_status: "confirmed",
        },
      });
      const refreshed = await getOwnerBookingDetails(row.id);
      return refreshed.ok ? { ok: true, booking: refreshed.booking } : refreshed;
    }

    if (input.action === "reject") {
      if (row.booking_status !== "pending" && row.booking_status !== "awaiting_confirmation") {
        return {
          ok: false,
          status: 400,
          error: `Only pending reservations can be rejected (current status: ${row.booking_status}).`,
        };
      }
      const rejectionReason = cleanReason || "Declined during owner review";
      await supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        requireWriteKey: true,
        body: {
          booking_status: "rejected",
          rejection_reason: rejectionReason,
          updated_at: now,
        },
      });
      if (row.booking_type === "fixed_package" && row.departure_id) {
        await supabaseRest("rpc/release_package_departure_slots", {
          method: "POST",
          requireWriteKey: true,
          body: { p_departure_id: row.departure_id, p_slots: row.traveller_count },
        });
      }
      await supabaseRest("booking_events", {
        method: "POST",
        requireWriteKey: true,
        body: {
          booking_id: row.id,
          actor_type: "owner",
          event_type: "rejected",
          summary: `Pending booking rejected by owner: ${rejectionReason}`,
          previous_status: row.booking_status,
          new_status: "rejected",
        },
      });
      const refreshed = await getOwnerBookingDetails(row.id);
      return refreshed.ok ? { ok: true, booking: refreshed.booking } : refreshed;
    }

    if (input.action === "cancel") {
      if (row.booking_status === "cancelled" || row.booking_status === "rejected") {
        return {
          ok: false,
          status: 400,
          error: `Booking is already ${row.booking_status}.`,
        };
      }
      const cancellationReason = cleanReason || "Cancelled by owner under cancellation policy";
      await supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
        method: "PATCH",
        requireWriteKey: true,
        body: {
          booking_status: "cancelled",
          cancellation_reason: cancellationReason,
          cancelled_at: now,
          updated_at: now,
        },
      });
      if (row.booking_type === "fixed_package" && row.departure_id) {
        await supabaseRest("rpc/release_package_departure_slots", {
          method: "POST",
          requireWriteKey: true,
          body: { p_departure_id: row.departure_id, p_slots: row.traveller_count },
        });
      }
      await supabaseRest("booking_events", {
        method: "POST",
        requireWriteKey: true,
        body: {
          booking_id: row.id,
          actor_type: "owner",
          event_type: "cancelled",
          summary: `Booking cancelled by owner: ${cancellationReason}`,
          previous_status: row.booking_status,
          new_status: "cancelled",
        },
      });
      const refreshed = await getOwnerBookingDetails(row.id);
      return refreshed.ok ? { ok: true, booking: refreshed.booking } : refreshed;
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const row = store.bookings.find((b) => b.id === input.bookingId);
    if (!row) {
      return { ok: false, status: 404, error: "Booking not found." };
    }

    let itinerary: ItineraryDay[] = [];
    if (row.booking_type === "fixed_package") {
      const pkg = store.packages.find((p) => p.id === row.package_id || p.slug === row.package_slug);
      itinerary = pkg?.itinerary || [];
    } else if (row.custom_request_id) {
      const req = store.customRequests.find((r) => r.id === row.custom_request_id);
      itinerary = req?.itinerary?.days || [];
    }

    if (input.action === "update_notes") {
      row.internal_notes = cleanNotes;
      row.updated_at = now;
      row.history = [
        createBookingEvent({
          bookingId: row.id,
          actorType: "owner",
          eventType: "note_added",
          summary: cleanNotes ? `Internal note saved: "${cleanNotes.slice(0, 140)}"` : "Internal notes cleared by owner.",
          createdAt: now,
        }),
        ...(row.history || []),
      ];
      await writeLocalStore(store);
      return { ok: true, booking: mapStoredToOwnerBooking(row, itinerary) };
    }

    if (input.action === "confirm") {
      if (row.booking_status !== "pending" && row.booking_status !== "awaiting_confirmation") {
        return {
          ok: false,
          status: 400,
          error: `Only pending reservations can be confirmed (current status: ${row.booking_status}).`,
        };
      }
      const prev = row.booking_status;
      row.booking_status = "confirmed";
      row.confirmed_at = now;
      row.updated_at = now;
      row.history = [
        createBookingEvent({
          bookingId: row.id,
          actorType: "owner",
          eventType: "confirmed",
          summary: cleanReason ? `Booking confirmed by owner (${cleanReason}).` : "Booking confirmed by owner.",
          previousStatus: prev,
          newStatus: "confirmed",
          createdAt: now,
        }),
        ...(row.history || []),
      ];
      await writeLocalStore(store);
      return { ok: true, booking: mapStoredToOwnerBooking(row, itinerary) };
    }

    if (input.action === "reject") {
      if (row.booking_status !== "pending" && row.booking_status !== "awaiting_confirmation") {
        return {
          ok: false,
          status: 400,
          error: `Only pending reservations can be rejected (current status: ${row.booking_status}).`,
        };
      }
      const prev = row.booking_status;
      const rejectionReason = cleanReason || "Declined during owner review";
      row.booking_status = "rejected";
      row.rejection_reason = rejectionReason;
      row.updated_at = now;

      if (row.booking_type === "fixed_package" && row.package_id && row.departure_id) {
        const pkg = store.packages.find((p) => p.id === row.package_id);
        const dep = pkg?.departures.find((d) => d.id === row.departure_id);
        if (dep) {
          dep.booked_slots = Math.max(0, dep.booked_slots - row.traveller_count);
          dep.is_available = dep.booked_slots < dep.total_slots;
        }
      }

      row.history = [
        createBookingEvent({
          bookingId: row.id,
          actorType: "owner",
          eventType: "rejected",
          summary: `Pending booking rejected by owner: ${rejectionReason}`,
          previousStatus: prev,
          newStatus: "rejected",
          createdAt: now,
        }),
        ...(row.history || []),
      ];
      await writeLocalStore(store);
      return { ok: true, booking: mapStoredToOwnerBooking(row, itinerary) };
    }

    if (input.action === "cancel") {
      if (row.booking_status === "cancelled" || row.booking_status === "rejected") {
        return {
          ok: false,
          status: 400,
          error: `Booking is already ${row.booking_status}.`,
        };
      }
      const prev = row.booking_status;
      const cancellationReason = cleanReason || "Cancelled by owner under cancellation policy";
      row.booking_status = "cancelled";
      row.cancelled_at = now;
      row.cancellation_reason = cancellationReason;
      row.updated_at = now;

      if (row.booking_type === "fixed_package" && row.package_id && row.departure_id) {
        const pkg = store.packages.find((p) => p.id === row.package_id);
        const dep = pkg?.departures.find((d) => d.id === row.departure_id);
        if (dep) {
          dep.booked_slots = Math.max(0, dep.booked_slots - row.traveller_count);
          dep.is_available = dep.booked_slots < dep.total_slots;
        }
      }

      if (row.booking_type === "custom_trip" && row.custom_request_id) {
        const req = store.customRequests.find((r) => r.id === row.custom_request_id);
        if (req && !req.is_demo_seed && req.status === "booked") {
          req.status = "accepted";
        }
      }

      row.history = [
        createBookingEvent({
          bookingId: row.id,
          actorType: "owner",
          eventType: "cancelled",
          summary: `Booking cancelled by owner: ${cancellationReason}`,
          previousStatus: prev,
          newStatus: "cancelled",
          createdAt: now,
        }),
        ...(row.history || []),
      ];
      await writeLocalStore(store);
      return { ok: true, booking: mapStoredToOwnerBooking(row, itinerary) };
    }

    return { ok: false, status: 400, error: "Unsupported owner booking action." };
  });
}

export interface OwnerCustomRequestsFilter {
  q?: string;
  destination?: string;
  status?: string;
  sort?: "newest" | "oldest" | "travel_asc";
}

function normalizeOwnerRequestExpiry(req: CustomTripRequest): CustomTripRequest {
  if (req.quotation && isQuotationExpired(req.quotation)) {
    return {
      ...req,
      status:
        req.status === "sent" || req.status === "quoted" || req.status === "change_requested"
          ? "expired"
          : req.status,
      quotation: { ...req.quotation, status: "expired" },
    };
  }
  return req;
}

export async function listAllCustomRequestsForOwner(
  filters: OwnerCustomRequestsFilter = {}
): Promise<{
  requests: CustomTripRequest[];
  source: "supabase" | "local";
}> {
  let baseList: CustomTripRequest[] = [];
  let source: "supabase" | "local" = "local";

  if (isSupabaseWriteConfigured()) {
    const [reqRes, quoteRes, evRes] = await Promise.all([
      supabaseRest<CustomTripRequest[]>(
        "custom_trip_requests?select=*&order=created_at.desc",
        { requireWriteKey: true }
      ),
      supabaseRest<TripQuotation[]>(
        "trip_quotations?select=*&order=created_at.desc",
        { requireWriteKey: true }
      ),
      supabaseRest<QuotationAuditEvent[]>(
        "quotation_events?select=*&order=created_at.desc",
        { requireWriteKey: true }
      ),
    ]);

    if (reqRes.ok && Array.isArray(reqRes.data)) {
      const quoteByReq = new Map<string, TripQuotation>();
      for (const q of quoteRes.data || []) {
        if (!quoteByReq.has(q.request_id)) quoteByReq.set(q.request_id, q);
      }
      const evByReq = new Map<string, QuotationAuditEvent[]>();
      for (const ev of evRes.data || []) {
        const l = evByReq.get(ev.request_id) || [];
        l.push(ev);
        evByReq.set(ev.request_id, l);
      }

      baseList = await Promise.all(
        reqRes.data.map(async (r) => {
          const { destination } = r.destination_id
            ? await getDestinationById(r.destination_id, { includeHidden: true })
            : { destination: null };
          return normalizeOwnerRequestExpiry({
            ...r,
            destination_name: destination?.name || r.custom_destination || r.destination_id,
            destination_image: destination?.image_url || "/destinations/dolomites.jpg",
            quotation: quoteByReq.get(r.id) || null,
            events: evByReq.get(r.id) || [],
          });
        })
      );
      source = "supabase";
    }
  }

  if (source !== "supabase") {
    baseList = await withStoreLock(async () => {
      const store = await readLocalStore();
      const quotesByRequest = new Map(store.quotations.map((q) => [q.request_id, q]));
      return store.customRequests
        .map((r) =>
          normalizeOwnerRequestExpiry({
            ...r,
            quotation: quotesByRequest.get(r.id) || r.quotation || null,
          })
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    });
  }

  const q = (filters.q || "").trim().toLowerCase();
  const dest = (filters.destination || "").trim().toLowerCase();
  const st = (filters.status || "").trim();

  const filtered = baseList.filter((r) => {
    if (q) {
      const matches =
        (r.request_reference || "").toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        (r.contact_name || "").toLowerCase().includes(q) ||
        (r.contact_email || "").toLowerCase().includes(q) ||
        r.destination_name.toLowerCase().includes(q);
      if (!matches) return false;
    }
    if (dest && dest !== "all" && r.destination_id.toLowerCase() !== dest) {
      return false;
    }
    if (st && st !== "all") {
      if (st === "sent") {
        if (r.status !== "sent" && r.status !== "quoted") return false;
      } else if (r.status !== st) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (filters.sort === "oldest") return a.created_at.localeCompare(b.created_at);
    if (filters.sort === "travel_asc")
      return a.preferred_start_date.localeCompare(b.preferred_start_date);
    return b.created_at.localeCompare(a.created_at);
  });

  return { requests: sorted, source };
}

export async function getOwnerCustomTripRequestById(requestId: string): Promise<
  | { ok: true; request: CustomTripRequest; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(requestId)) {
    return { ok: false, status: 400, error: "Invalid custom trip request ID." };
  }
  const { requests, source } = await listAllCustomRequestsForOwner();
  const found = requests.find((r) => r.id === requestId);
  if (!found) {
    return { ok: false, status: 404, error: "Custom trip request not found." };
  }
  return { ok: true, request: found, source };
}

export async function markCustomTripUnderReview(requestId: string): Promise<
  | { ok: true; request: CustomTripRequest }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(requestId)) {
    return { ok: false, status: 400, error: "Invalid custom trip request ID." };
  }
  const now = new Date().toISOString();

  if (isSupabaseWriteConfigured()) {
    const existingRes = await getOwnerCustomTripRequestById(requestId);
    if (existingRes.ok && existingRes.source === "supabase") {
      const req = existingRes.request;
      if (req.status === "booked" || req.status === "accepted") {
        return { ok: false, status: 400, error: `Request is already ${req.status}.` };
      }
      await Promise.all([
        supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(req.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: { status: "under_review", updated_at: now },
        }),
        supabaseRest("quotation_events", {
          method: "POST",
          requireWriteKey: true,
          body: {
            request_id: req.id,
            actor_type: "owner",
            event_type: "marked_under_review",
            summary: "Owner marked request as Under Review.",
            previous_status: req.status,
            new_status: "under_review",
          },
        }),
      ]);
      const refreshed = await getOwnerCustomTripRequestById(req.id);
      return refreshed.ok ? { ok: true, request: refreshed.request } : refreshed;
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const idx = store.customRequests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Custom trip request not found." };
    }
    const req = store.customRequests[idx];
    if (req.status === "booked" || req.status === "accepted") {
      return { ok: false, status: 400, error: `Request is already ${req.status}.` };
    }
    const prev = req.status;
    req.status = "under_review";
    req.events = [
      createQuotationEvent({
        requestId: req.id,
        actorType: "owner",
        eventType: "marked_under_review",
        summary: "Owner marked custom trip request as Under Review.",
        previousStatus: prev,
        newStatus: "under_review",
        createdAt: now,
      }),
      ...(req.events || []),
    ];
    store.customRequests[idx] = req;
    await writeLocalStore(store);
    return { ok: true, request: req };
  });
}

export async function issueOwnerCustomQuotation(input: {
  requestId: string;
  action?: "save_draft" | "send";
  title?: string;
  travellersCount?: number;
  taxRatePercent?: number;
  costBreakdown: CostBreakdownItem[];
  discountAmount?: number;
  paymentTerms?: string;
  ownerNotes?: string;
  inclusions?: string[];
  exclusions?: string[];
  proposedItinerary?: ItineraryDay[];
  optionalAddons?: OptionalAddon[];
  validUntilDate?: string;
  validDays?: number;
}): Promise<
  | { ok: true; request: CustomTripRequest; quotation: TripQuotation }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(input.requestId)) {
    return { ok: false, status: 400, error: "Invalid custom trip request ID." };
  }

  const mode = input.action === "save_draft" ? "save_draft" : "send";

  const validItems = (input.costBreakdown || [])
    .map((i) => ({
      label: sanitizeText(i.label, 120),
      category: sanitizeText(i.category || "Guide & Other Services", 60) || "Guide & Other Services",
      amount: Math.max(0, Math.round(Number(i.amount) || 0)),
    }))
    .filter((i) => i.label.length >= 2 && i.amount > 0);

  if (validItems.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Please include at least one itemized cost breakdown line item.",
    };
  }

  const taxRate = Math.min(50, Math.max(0, Number(input.taxRatePercent ?? 5) || 0));
  const subtotalAmount = validItems.reduce((sum, i) => sum + i.amount, 0);
  const discountAmount = Math.min(
    subtotalAmount,
    Math.max(0, Math.round(Number(input.discountAmount) || 0))
  );
  const taxable = Math.max(0, subtotalAmount - discountAmount);
  const taxAmount = Math.round((taxable * taxRate) / 100);
  const agreedPrice = taxable + taxAmount;

  const todayIso = new Date().toISOString().slice(0, 10);
  let validUntil = "";
  if (input.validUntilDate && isValidIsoDate(input.validUntilDate)) {
    if (mode === "send" && input.validUntilDate < todayIso) {
      return { ok: false, status: 400, error: "Quotation validity date must be today or in the future." };
    }
    validUntil = `${input.validUntilDate}T23:59:59.000Z`;
  } else {
    validUntil = new Date(
      Date.now() + Math.max(1, Math.min(90, Number(input.validDays) || 14)) * 86400_000
    ).toISOString();
  }

  const now = new Date().toISOString();
  const cleanNotes = sanitizeText(input.ownerNotes || "", 800);
  const paymentTerms =
    sanitizeText(input.paymentTerms || "", 400) ||
    "Reservation confirmed upon booking acceptance; payment collected via Cashfree Payments Sandbox checkout.";

  const inclusions = Array.isArray(input.inclusions)
    ? input.inclusions.map((s) => sanitizeText(s, 200)).filter(Boolean)
    : ["Curated boutique accommodation", "Private ground transfers", "Dedicated Tripora concierge"];
  const exclusions = Array.isArray(input.exclusions)
    ? input.exclusions.map((s) => sanitizeText(s, 200)).filter(Boolean)
    : ["International airfare & visa fees", "Personal travel insurance"];

  if (isSupabaseWriteConfigured()) {
    const reqRes = await supabaseRest<CustomTripRequest[]>(
      `custom_trip_requests?id=eq.${encodeURIComponent(input.requestId)}&select=*`,
      { requireWriteKey: true }
    );
    if (reqRes.ok && Array.isArray(reqRes.data) && reqRes.data.length > 0) {
      const reqRow = reqRes.data[0];
      if (reqRow.status === "booked") {
        return {
          ok: false,
          status: 409,
          error: "This custom trip already has a finalized booking. Existing booking snapshots remain immutable.",
        };
      }

      const prevQuotes = await supabaseRest<TripQuotation[]>(
        `trip_quotations?request_id=eq.${encodeURIComponent(reqRow.id)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      );
      const prevQuote = prevQuotes.data?.[0];
      const nextVersion = prevQuote ? (prevQuote.version || 1) + (mode === "send" ? 1 : 0) : 1;
      const travellersCount = Math.max(
        1,
        Math.floor(Number(input.travellersCount || reqRow.travelers_count || 2))
      );
      const perPersonPrice = Math.round(agreedPrice / travellersCount);
      const quoteStatus = mode === "save_draft" ? "draft" : "sent";
      const reqStatus = mode === "save_draft" ? "draft" : "sent";
      const ownerApproved = mode === "send";
      const quoteId = prevQuote?.status === "draft" ? prevQuote.id : crypto.randomUUID();
      const quoteTitle =
        sanitizeText(input.title || "", 140) || `${reqRow.title} (Quotation v${nextVersion})`;

      const upsertRes = await supabaseRest<TripQuotation[]>("trip_quotations?on_conflict=id", {
        method: "POST",
        requireWriteKey: true,
        prefer: "resolution=merge-duplicates,return=representation",
        body: {
          id: quoteId,
          request_id: reqRow.id,
          destination_id: reqRow.destination_id,
          version: nextVersion,
          title: quoteTitle,
          currency: "INR",
          travellers_count: travellersCount,
          per_person_price: perPersonPrice,
          tax_rate_percent: taxRate,
          cost_breakdown: validItems,
          subtotal_amount: subtotalAmount,
          discount_amount: discountAmount,
          tax_amount: taxAmount,
          agreed_price: agreedPrice,
          payment_terms: paymentTerms,
          proposed_itinerary: Array.isArray(input.proposedItinerary)
            ? input.proposedItinerary
            : reqRow.itinerary?.days || [],
          inclusions,
          exclusions,
          optional_addons: Array.isArray(input.optionalAddons) ? input.optionalAddons : [],
          owner_notes: cleanNotes || "Prepared by Tripora Owner Concierge.",
          valid_until: validUntil,
          owner_approved: ownerApproved,
          status: quoteStatus,
          sent_at: mode === "send" ? now : prevQuote?.sent_at || null,
          updated_at: now,
        },
      });

      if (upsertRes.ok && Array.isArray(upsertRes.data) && upsertRes.data.length > 0) {
        await Promise.all([
          supabaseRest(`custom_trip_requests?id=eq.${encodeURIComponent(reqRow.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: { status: reqStatus, owner_approved: ownerApproved, updated_at: now },
          }),
          supabaseRest("quotation_events", {
            method: "POST",
            requireWriteKey: true,
            body: {
              request_id: reqRow.id,
              quotation_id: quoteId,
              actor_type: "owner",
              event_type: mode === "save_draft" ? "draft_saved" : prevQuote ? "quotation_updated" : "quotation_sent",
              summary:
                mode === "save_draft"
                  ? `Quotation draft v${nextVersion} saved (₹${agreedPrice}).`
                  : `Quotation v${nextVersion} sent to customer (₹${agreedPrice}, valid until ${validUntil.slice(0, 10)}).`,
              previous_status: reqRow.status,
              new_status: reqStatus,
            },
          }),
        ]);
        const q = upsertRes.data[0];
        return {
          ok: true,
          quotation: q,
          request: { ...reqRow, status: reqStatus, owner_approved: ownerApproved, quotation: q },
        };
      }
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const reqIdx = store.customRequests.findIndex((r) => r.id === input.requestId);
    if (reqIdx === -1) {
      return { ok: false, status: 404, error: "Custom trip request not found." };
    }
    const reqRow = store.customRequests[reqIdx];
    if (reqRow.status === "booked") {
      return {
        ok: false,
        status: 409,
        error: "This custom trip already has a finalized booking. Existing booking snapshots remain immutable.",
      };
    }

    const prevQuote = store.quotations.find((q) => q.request_id === reqRow.id);
    const nextVersion = prevQuote
      ? (prevQuote.version || 1) + (mode === "send" && prevQuote.status !== "draft" ? 1 : 0)
      : 1;
    const travellersCount = Math.max(
      1,
      Math.floor(Number(input.travellersCount || reqRow.travelers_count || 2))
    );
    const perPersonPrice = Math.round(agreedPrice / travellersCount);
    const quoteStatus = mode === "save_draft" ? "draft" : "sent";
    const reqStatus = mode === "save_draft" ? "draft" : "sent";
    const ownerApproved = mode === "send";
    const prevReqStatus = reqRow.status;

    const quote: TripQuotation = {
      id: prevQuote?.status === "draft" ? prevQuote.id : crypto.randomUUID(),
      request_id: reqRow.id,
      destination_id: reqRow.destination_id,
      version: nextVersion,
      title:
        sanitizeText(input.title || "", 140) || `${reqRow.title} (Quotation v${nextVersion})`,
      currency: "INR",
      travellers_count: travellersCount,
      per_person_price: perPersonPrice,
      tax_rate_percent: taxRate,
      cost_breakdown: validItems,
      subtotal_amount: subtotalAmount,
      discount_amount: discountAmount,
      tax_amount: taxAmount,
      agreed_price: agreedPrice,
      payment_terms: paymentTerms,
      proposed_itinerary: Array.isArray(input.proposedItinerary) && input.proposedItinerary.length > 0
        ? input.proposedItinerary
        : reqRow.itinerary?.days || [],
      inclusions,
      exclusions,
      optional_addons: Array.isArray(input.optionalAddons)
        ? input.optionalAddons
        : prevQuote?.optional_addons || [],
      owner_notes: cleanNotes || "Reviewed and prepared by Tripora Owner Concierge.",
      customer_change_message:
        mode === "send" ? "" : prevQuote?.customer_change_message || "",
      valid_until: validUntil,
      owner_approved: ownerApproved,
      status: quoteStatus,
      sent_at: mode === "send" ? now : prevQuote?.sent_at || null,
      accepted_at: null,
      declined_at: null,
      created_at: now,
    };

    store.quotations = [
      quote,
      ...store.quotations.filter((q) => q.request_id !== reqRow.id),
    ];
    reqRow.status = reqStatus;
    reqRow.owner_approved = ownerApproved;
    reqRow.quotation = quote;
    reqRow.events = [
      createQuotationEvent({
        requestId: reqRow.id,
        quotationId: quote.id,
        actorType: "owner",
        eventType:
          mode === "save_draft"
            ? "draft_saved"
            : prevQuote
              ? "quotation_updated"
              : "quotation_sent",
        summary:
          mode === "save_draft"
            ? `Quotation draft v${nextVersion} saved by owner (₹${agreedPrice}).`
            : `Quotation v${nextVersion} sent to customer (₹${agreedPrice}, valid until ${validUntil.slice(0, 10)}).`,
        previousStatus: prevReqStatus,
        newStatus: reqStatus,
        createdAt: now,
      }),
      ...(reqRow.events || []),
    ];
    store.customRequests[reqIdx] = reqRow;
    await writeLocalStore(store);

    return { ok: true, request: reqRow, quotation: quote };
  });
}


// ============================================================================
// OWNER DESTINATION & TRAVEL PACKAGE CRUD OPERATIONS
// ============================================================================
export interface UpsertTravelPackageInput {
  slug?: string;
  destination_id: string;
  title: string;
  subtitle?: string;
  summary: string;
  duration_days: number;
  duration_nights: number;
  price_per_person: number;
  max_guests_per_booking: number;
  tax_rate_percent: number;
  group_discount_threshold: number;
  group_discount_percent: number;
  image_url: string;
  gallery_images?: string[];
  accommodation_details?: string;
  transportation_details?: string;
  cancellation_policy?: string;
  inclusions?: string[];
  exclusions?: string[];
  itinerary?: ItineraryDay[];
  optional_addons?: OptionalAddon[];
  departures?: Array<{
    id?: string;
    departure_date: string;
    return_date: string;
    total_slots: number;
    is_available: boolean;
  }>;
  publish_status?: PackagePublishStatus;
}

const VALID_PUBLISH_STATUSES = new Set<PackagePublishStatus>([
  "draft",
  "published",
  "unpublished",
  "archived",
]);

function normalizeAndValidatePackageFields(
  input: Partial<UpsertTravelPackageInput>,
  existing?: TravelPackage
):
  | { ok: true; normalized: Omit<TravelPackage, "destination_name" | "destination_region"> }
  | { ok: false; error: string } {
  const title = sanitizeText(input.title ?? existing?.title ?? "", 140);
  const subtitle = sanitizeText(input.subtitle ?? existing?.subtitle ?? "", 180);
  const summary = sanitizeText(input.summary ?? existing?.summary ?? "", 1200);
  const destinationId = sanitizeText(
    input.destination_id ?? existing?.destination_id ?? "",
    80
  );

  if (title.length < 3) {
    return { ok: false, error: "Package title must be at least 3 characters." };
  }
  if (summary.length < 10) {
    return { ok: false, error: "Short description must be at least 10 characters." };
  }
  if (!isValidSlugId(destinationId)) {
    return { ok: false, error: "Please select a valid destination." };
  }

  const durationDays = Number(input.duration_days ?? existing?.duration_days ?? 3);
  const durationNights = Number(input.duration_nights ?? existing?.duration_nights ?? 2);
  if (!Number.isInteger(durationDays) || durationDays < 1 || durationDays > 60) {
    return { ok: false, error: "Duration days must be between 1 and 60." };
  }
  if (!Number.isInteger(durationNights) || durationNights < 0 || durationNights > 60) {
    return { ok: false, error: "Duration nights must be between 0 and 60." };
  }

  const pricePerPerson = Math.round(
    Number(input.price_per_person ?? existing?.price_per_person ?? 0)
  );
  if (!Number.isFinite(pricePerPerson) || pricePerPerson < 0 || pricePerPerson > 10_000_000) {
    return { ok: false, error: "Price per person in INR must be a valid non-negative number." };
  }

  const maxGuests = Number(input.max_guests_per_booking ?? existing?.max_guests_per_booking ?? 8);
  if (!Number.isInteger(maxGuests) || maxGuests < 1 || maxGuests > 50) {
    return { ok: false, error: "Maximum traveller capacity per booking must be 1–50." };
  }

  const taxRate = Number(input.tax_rate_percent ?? existing?.tax_rate_percent ?? 5);
  if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 50) {
    return { ok: false, error: "Tax rate percent must be between 0 and 50." };
  }

  const discountThreshold = Number(
    input.group_discount_threshold ?? existing?.group_discount_threshold ?? 4
  );
  const discountPercent = Number(
    input.group_discount_percent ?? existing?.group_discount_percent ?? 0
  );
  if (!Number.isInteger(discountThreshold) || discountThreshold < 2 || discountThreshold > 30) {
    return { ok: false, error: "Group discount threshold must be 2–30 travellers." };
  }
  if (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 80) {
    return { ok: false, error: "Discount percent must be between 0 and 80." };
  }

  const imageUrl = sanitizeText(input.image_url ?? existing?.image_url ?? "", 400);
  if (!isSafeImageUrlOrPath(imageUrl)) {
    return { ok: false, error: "A valid cover image URL or uploaded image is required." };
  }

  const rawGallery = Array.isArray(input.gallery_images)
    ? input.gallery_images
    : existing?.gallery_images || [imageUrl];
  const galleryImages = rawGallery
    .map((u) => sanitizeText(u, 400))
    .filter((u) => isSafeImageUrlOrPath(u));
  if (galleryImages.length === 0) {
    galleryImages.push(imageUrl);
  }

  const publishStatus = (input.publish_status ?? existing?.publish_status ?? "draft") as PackagePublishStatus;
  if (!VALID_PUBLISH_STATUSES.has(publishStatus)) {
    return { ok: false, error: "Invalid package publish status." };
  }

  const slugSource = input.slug ?? existing?.slug ?? title;
  const cleanSlug = slugSource
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 72);
  if (!isValidSlugId(cleanSlug)) {
    return { ok: false, error: "Invalid package slug." };
  }

  const inclusions = Array.isArray(input.inclusions)
    ? input.inclusions.map((s) => sanitizeText(s, 200)).filter(Boolean)
    : existing?.inclusions || [];
  const exclusions = Array.isArray(input.exclusions)
    ? input.exclusions.map((s) => sanitizeText(s, 200)).filter(Boolean)
    : existing?.exclusions || [];

  const rawItinerary = Array.isArray(input.itinerary)
    ? input.itinerary
    : existing?.itinerary || [];
  const itinerary: ItineraryDay[] = rawItinerary.map((day, idx) => {
    const acts = Array.isArray(day.activities)
      ? day.activities.map((a) => sanitizeText(a, 300)).filter(Boolean)
      : [];
    const fallbackActivity = sanitizeText(day.activity || "", 500);
    const timeLabel = sanitizeText(day.timeLabel || day.timeOfDay || "Full Day", 60);
    const dayImg = sanitizeText(day.image || "", 400);
    return {
      day: idx + 1,
      title: sanitizeText(day.title || `Day ${idx + 1}`, 140),
      timeOfDay: timeLabel,
      timeLabel,
      image: isSafeImageUrlOrPath(dayImg) ? dayImg : imageUrl,
      imageAlt: sanitizeText(day.imageAlt || `${title} Day ${idx + 1}`, 160),
      activities: acts.length > 0 ? acts : fallbackActivity ? [fallbackActivity] : [],
      activity: acts.length > 0 ? acts.join(" ") : fallbackActivity,
      atmosphere: sanitizeText(day.atmosphere || "", 160),
      photoTip: sanitizeText(day.photoTip || "", 240),
    };
  });

  const rawAddons = Array.isArray(input.optional_addons)
    ? input.optional_addons
    : existing?.optional_addons || [];
  const optionalAddons: OptionalAddon[] = rawAddons
    .map((a, idx) => ({
      id: sanitizeText(a.id || `addon-${idx + 1}`, 60),
      name: sanitizeText(a.name, 100),
      description: sanitizeText(a.description || "", 240),
      price: Math.max(0, Math.round(Number(a.price) || 0)),
      pricingMode: (a.pricingMode === "per_person" ? "per_person" : "per_booking") as
        | "per_person"
        | "per_booking",
    }))
    .filter((a) => a.name.length >= 2);

  const packageId = existing?.id || crypto.randomUUID();
  const existingDeparturesById = new Map(
    (existing?.departures || []).map((d) => [d.id, d])
  );

  const rawDepartures = Array.isArray(input.departures)
    ? input.departures
    : existing?.departures || [];

  const departures: PackageDeparture[] = [];
  const seenDates = new Set<string>();
  for (const dep of rawDepartures) {
    const depDate = sanitizeText(dep.departure_date, 20);
    const retDate = sanitizeText(dep.return_date, 20);
    if (!isValidIsoDate(depDate) || !isValidIsoDate(retDate) || retDate < depDate) {
      return {
        ok: false,
        error: `Invalid departure/return date range (${depDate} → ${retDate}).`,
      };
    }
    if (seenDates.has(depDate)) {
      return { ok: false, error: `Duplicate departure date: ${depDate}.` };
    }
    seenDates.add(depDate);

    const prev = dep.id ? existingDeparturesById.get(dep.id) : undefined;
    const bookedSlots = prev?.booked_slots || 0;
    const totalSlots = Math.floor(Number(dep.total_slots));
    if (!Number.isInteger(totalSlots) || totalSlots < 1 || totalSlots > 200) {
      return { ok: false, error: "Departure capacity must be between 1 and 200." };
    }
    if (totalSlots < bookedSlots) {
      return {
        ok: false,
        error: `Cannot reduce capacity on ${depDate} below already booked slots (${bookedSlots}).`,
      };
    }
    const isAvail = Boolean(dep.is_available) && bookedSlots < totalSlots;
    departures.push({
      id: prev?.id || (dep.id && isValidUuid(dep.id) ? dep.id : crypto.randomUUID()),
      package_id: packageId,
      departure_date: depDate,
      return_date: retDate,
      total_slots: totalSlots,
      booked_slots: bookedSlots,
      is_available: isAvail,
    });
  }

  return {
    ok: true,
    normalized: {
      id: packageId,
      slug: cleanSlug,
      destination_id: destinationId,
      title,
      subtitle,
      summary,
      duration_days: durationDays,
      duration_nights: durationNights,
      price_per_person: pricePerPerson,
      currency: "INR",
      max_guests_per_booking: maxGuests,
      tax_rate_percent: taxRate,
      group_discount_threshold: discountThreshold,
      group_discount_percent: discountPercent,
      image_url: imageUrl,
      gallery_images: galleryImages,
      accommodation_details: sanitizeText(
        input.accommodation_details ?? existing?.accommodation_details ?? "",
        1000
      ),
      transportation_details: sanitizeText(
        input.transportation_details ?? existing?.transportation_details ?? "",
        1000
      ),
      cancellation_policy: sanitizeText(
        input.cancellation_policy ?? existing?.cancellation_policy ?? "",
        1000
      ),
      inclusions,
      exclusions,
      itinerary,
      optional_addons: optionalAddons,
      departures,
      publish_status: publishStatus,
      is_active: publishStatus === "published",
    },
  };
}

export async function createOwnerTravelPackage(
  input: UpsertTravelPackageInput
): Promise<
  | { ok: true; pkg: TravelPackage; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  const check = normalizeAndValidatePackageFields(input);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const { destination } = await getDestinationById(check.normalized.destination_id, {
    includeHidden: true,
  });
  if (!destination) {
    return { ok: false, status: 404, error: "Selected destination was not found." };
  }

  const fullPkg: TravelPackage = {
    ...check.normalized,
    destination_name: destination.name,
    destination_region: destination.region,
  };

  if (isSupabaseWriteConfigured()) {
    const now = new Date().toISOString();
    const pkgRes = await supabaseRest<DbPackageRow[]>("travel_packages", {
      method: "POST",
      requireWriteKey: true,
      prefer: "return=representation",
      body: {
        id: fullPkg.id,
        slug: fullPkg.slug,
        destination_id: fullPkg.destination_id,
        title: fullPkg.title,
        subtitle: fullPkg.subtitle,
        summary: fullPkg.summary,
        duration_days: fullPkg.duration_days,
        duration_nights: fullPkg.duration_nights,
        price_per_person: fullPkg.price_per_person,
        currency: "INR",
        max_guests_per_booking: fullPkg.max_guests_per_booking,
        tax_rate_percent: fullPkg.tax_rate_percent,
        group_discount_threshold: fullPkg.group_discount_threshold,
        group_discount_percent: fullPkg.group_discount_percent,
        image_url: fullPkg.image_url,
        gallery_images: fullPkg.gallery_images,
        accommodation_details: fullPkg.accommodation_details,
        transportation_details: fullPkg.transportation_details,
        cancellation_policy: fullPkg.cancellation_policy,
        inclusions: fullPkg.inclusions,
        exclusions: fullPkg.exclusions,
        itinerary: fullPkg.itinerary,
        optional_addons: fullPkg.optional_addons,
        publish_status: fullPkg.publish_status,
        is_active: fullPkg.is_active,
        updated_at: now,
      },
    });

    if (pkgRes.ok && Array.isArray(pkgRes.data) && pkgRes.data.length > 0) {
      if (fullPkg.departures.length > 0) {
        await supabaseRest("package_departures", {
          method: "POST",
          requireWriteKey: true,
          body: fullPkg.departures.map((d) => ({
            id: d.id,
            package_id: fullPkg.id,
            departure_date: d.departure_date,
            return_date: d.return_date,
            total_slots: d.total_slots,
            booked_slots: 0,
            is_available: d.is_available,
          })),
        });
      }
      return { ok: true, pkg: fullPkg, source: "supabase" };
    }
    if (!pkgRes.ok && pkgRes.status === 409) {
      return { ok: false, status: 409, error: `Package slug "${fullPkg.slug}" already exists.` };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    if (store.packages.some((p) => p.slug === fullPkg.slug)) {
      return { ok: false, status: 409, error: `Package slug "${fullPkg.slug}" already exists.` };
    }
    store.packages.unshift(fullPkg);
    await writeLocalStore(store);
    return { ok: true, pkg: fullPkg, source: "local" };
  });
}

export async function updateOwnerTravelPackage(
  idOrSlug: string,
  patch: Partial<UpsertTravelPackageInput>
): Promise<
  | { ok: true; pkg: TravelPackage; source: "supabase" | "local" }
  | { ok: false; status: number; error: string }
> {
  const existingRes = await getTravelPackageBySlug(idOrSlug, { includeUnpublished: true });
  if (!existingRes.pkg) {
    return { ok: false, status: 404, error: "Travel package not found." };
  }

  const check = normalizeAndValidatePackageFields(patch, existingRes.pkg);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error };
  }

  const { destination } = await getDestinationById(check.normalized.destination_id, {
    includeHidden: true,
  });
  if (!destination) {
    return { ok: false, status: 404, error: "Selected destination was not found." };
  }

  const updatedPkg: TravelPackage = {
    ...check.normalized,
    destination_name: destination.name,
    destination_region: destination.region,
  };

  if (isSupabaseWriteConfigured()) {
    const now = new Date().toISOString();
    const res = await supabaseRest<DbPackageRow[]>(
      `travel_packages?id=eq.${encodeURIComponent(existingRes.pkg.id)}`,
      {
        method: "PATCH",
        requireWriteKey: true,
        prefer: "return=representation",
        body: {
          slug: updatedPkg.slug,
          destination_id: updatedPkg.destination_id,
          title: updatedPkg.title,
          subtitle: updatedPkg.subtitle,
          summary: updatedPkg.summary,
          duration_days: updatedPkg.duration_days,
          duration_nights: updatedPkg.duration_nights,
          price_per_person: updatedPkg.price_per_person,
          max_guests_per_booking: updatedPkg.max_guests_per_booking,
          tax_rate_percent: updatedPkg.tax_rate_percent,
          group_discount_threshold: updatedPkg.group_discount_threshold,
          group_discount_percent: updatedPkg.group_discount_percent,
          image_url: updatedPkg.image_url,
          gallery_images: updatedPkg.gallery_images,
          accommodation_details: updatedPkg.accommodation_details,
          transportation_details: updatedPkg.transportation_details,
          cancellation_policy: updatedPkg.cancellation_policy,
          inclusions: updatedPkg.inclusions,
          exclusions: updatedPkg.exclusions,
          itinerary: updatedPkg.itinerary,
          optional_addons: updatedPkg.optional_addons,
          publish_status: updatedPkg.publish_status,
          is_active: updatedPkg.is_active,
          updated_at: now,
        },
      }
    );

    if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
      if (Array.isArray(patch.departures)) {
        for (const dep of updatedPkg.departures) {
          await supabaseRest("package_departures?on_conflict=id", {
            method: "POST",
            requireWriteKey: true,
            prefer: "resolution=merge-duplicates",
            body: {
              id: dep.id,
              package_id: updatedPkg.id,
              departure_date: dep.departure_date,
              return_date: dep.return_date,
              total_slots: dep.total_slots,
              booked_slots: dep.booked_slots,
              is_available: dep.is_available,
            },
          });
        }
      }
      return { ok: true, pkg: updatedPkg, source: "supabase" };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const idx = store.packages.findIndex((p) => p.id === existingRes.pkg!.id);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Travel package not found." };
    }
    const slugCollision = store.packages.some(
      (p, i) => i !== idx && p.slug === updatedPkg.slug
    );
    if (slugCollision) {
      return { ok: false, status: 409, error: `Package slug "${updatedPkg.slug}" already exists.` };
    }
    store.packages[idx] = updatedPkg;
    await writeLocalStore(store);
    return { ok: true, pkg: updatedPkg, source: "local" };
  });
}


// ============================================================================
// CASHFREE SANDBOX (TEST MODE) PAYMENTS (Full + Advance 20% + Remaining Balance)
// ============================================================================
function validateBookingPaymentEligibility(
  booking: Pick<
    BookingRecord,
    | "booking_type"
    | "booking_status"
    | "payment_status"
    | "payment_plan"
    | "advance_percent"
    | "amount_paid"
    | "remaining_balance"
    | "total_amount"
    | "currency"
    | "price_snapshot"
  >,
  linkedQuotation?: TripQuotation | null,
  requestedPlan?: PaymentAttemptPlan
):
  | {
      ok: true;
      amountInr: number;
      amountPaise: number;
      planBreakdown: ReturnType<typeof calculatePaymentAmounts>;
    }
  | { ok: false; status: number; error: string } {
  if (booking.booking_status === "cancelled" || booking.booking_status === "rejected") {
    return {
      ok: false,
      status: 400,
      error: "Cancelled or rejected bookings are not eligible for payment.",
    };
  }

  if (isBookingFullyPaid(booking.payment_status) || booking.payment_status === "refunded") {
    return {
      ok: false,
      status: 409,
      error: "Payment for this booking has already been completed.",
    };
  }

  const totalAmount = Number(booking.total_amount);
  const snapshotTotal = Number(booking.price_snapshot?.finalAmount);
  if (
    !Number.isFinite(totalAmount) ||
    totalAmount <= 0 ||
    booking.currency !== "INR" ||
    (Number.isFinite(snapshotTotal) && Math.round(snapshotTotal) !== Math.round(totalAmount))
  ) {
    return {
      ok: false,
      status: 400,
      error: "Booking payable amount could not be validated from stored pricing snapshot.",
    };
  }

  if (booking.booking_type === "custom_trip") {
    if (!linkedQuotation) {
      return {
        ok: false,
        status: 400,
        error: "Linked custom trip quotation could not be found for payment.",
      };
    }
    if (linkedQuotation.status === "expired") {
      return {
        ok: false,
        status: 400,
        error: "Custom quotation has expired and is no longer eligible for payment.",
      };
    }
    if (linkedQuotation.status !== "accepted") {
      return {
        ok: false,
        status: 400,
        error: "Custom trip quotation must be accepted before payment can proceed.",
      };
    }
  }

  const amountPaid = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
  const planBreakdown = calculatePaymentAmounts({
    totalAmount,
    amountPaid,
    requestedPlan: requestedPlan || booking.payment_plan || "full",
    advancePercent: booking.advance_percent,
  });

  if (planBreakdown.amountPayableNow <= 0) {
    return {
      ok: false,
      status: 409,
      error: "No remaining balance is due for this booking.",
    };
  }

  const amountPaise = Math.round(planBreakdown.amountPayableNow * 100);
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    return { ok: false, status: 400, error: "Invalid payable INR amount." };
  }

  return {
    ok: true,
    amountInr: planBreakdown.amountPayableNow,
    amountPaise,
    planBreakdown,
  };
}

export async function createCashfreeOrderForBooking(input: {
  bookingId: string;
  paymentPlan?: PaymentAttemptPlan;
  paymentMethod?: string | null;
  returnUrlBase: string;
  notifyUrl: string;
  visitorId: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<
  | {
      ok: true;
      orderId: string;
      cfOrderId: string | null;
      paymentSessionId: string;
      amountInr: number;
      amountPaise: number;
      totalAmount: number;
      amountPaid: number;
      remainingBalanceAfter: number;
      paymentPlan: PaymentAttemptPlan;
      advancePercent: number;
      currency: "INR";
      bookingReference: string;
      tripTitle: string;
      payment: PaymentTransactionRecord;
    }
  | { ok: false; status: number; code?: string; error: string }
> {
  if (!isValidUuid(input.bookingId)) {
    return { ok: false, status: 400, error: "Invalid booking identifier." };
  }

  const creds = getCashfreeSandboxCredentials();
  if (!creds.ok) {
    return creds;
  }

  const cleanMethod = input.paymentMethod ? sanitizeText(input.paymentMethod, 40) : "";

  const initiateWithGateway = async (
    row: BookingRecord,
    attemptPlan: PaymentAttemptPlan,
    eligible: {
      amountInr: number;
      amountPaise: number;
      planBreakdown: ReturnType<typeof calculatePaymentAmounts> & {
        attemptPlan: PaymentAttemptPlan;
        effectiveBookingPlan: PaymentPlan;
      };
    }
  ) => {
    const orderId = generateCashfreeOrderId();
    const returnUrl = `${input.returnUrlBase}?order_id={order_id}&booking_id=${encodeURIComponent(row.id)}`;

    const cfRes = await createCashfreeSandboxOrder({
      orderId,
      amountInr: eligible.amountInr,
      customerId: row.user_id || row.visitor_id || row.id,
      customerName: row.primary_contact.fullName,
      customerEmail: row.primary_contact.email,
      customerPhone: row.primary_contact.phone,
      returnUrl,
      notifyUrl: input.notifyUrl,
      orderNote: `Tripora ${row.booking_reference} (${attemptPlan})`,
    });

    if (!cfRes.ok) {
      return cfRes;
    }

    const now = new Date().toISOString();
    const paymentRecord: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      booking_id: row.id,
      booking_reference: row.booking_reference,
      provider: "cashfree_sandbox",
      payment_method: cleanMethod || null,
      is_demo: false,
      payment_plan: attemptPlan,
      order_id: cfRes.order.order_id,
      payment_id: cfRes.order.cf_order_id ? String(cfRes.order.cf_order_id) : null,
      amount_paise: eligible.amountPaise,
      amount_inr: eligible.amountInr,
      currency: "INR",
      status: "created",
      payment_verified: false,
      failure_code: null,
      failure_reason: null,
      paid_at: null,
      created_at: now,
      updated_at: now,
    };

    return {
      ok: true as const,
      orderId: cfRes.order.order_id,
      cfOrderId: cfRes.order.cf_order_id ? String(cfRes.order.cf_order_id) : null,
      paymentSessionId: cfRes.paymentSessionId,
      paymentRecord,
      now,
    };
  };

  if (isSupabaseWriteConfigured()) {
    const bRes = await supabaseRest<DbBookingRow[]>(
      `bookings?id=eq.${encodeURIComponent(input.bookingId)}&select=*`,
      { requireWriteKey: true }
    );
    if (bRes.ok && Array.isArray(bRes.data) && bRes.data.length > 0) {
      const row = bRes.data[0];
      if (!isBookingOwner(row, input)) {
        return {
          ok: false,
          status: 403,
          error: "Access denied. Only the booking owner can initiate payment.",
        };
      }

      let linkedQuotation: TripQuotation | null = null;
      if (row.booking_type === "custom_trip" && row.quotation_id) {
        const qRes = await supabaseRest<TripQuotation[]>(
          `trip_quotations?id=eq.${encodeURIComponent(row.quotation_id)}&select=*`,
          { requireWriteKey: true }
        );
        linkedQuotation = qRes.data?.[0] || null;
      }

      const mappedBooking = mapDbBookingToRecord(row);
      const eligible = validateBookingPaymentEligibility(
        mappedBooking,
        linkedQuotation,
        input.paymentPlan
      );
      if (!eligible.ok) {
        return eligible;
      }

      const { planBreakdown } = eligible;
      const initiated = await initiateWithGateway(
        mappedBooking,
        planBreakdown.attemptPlan,
        eligible
      );
      if (!initiated.ok) {
        return initiated;
      }

      const nextBookingPaymentStatus: PaymentStatus =
        planBreakdown.amountPaid > 0 ? "partially_paid" : "pending";

      await Promise.all([
        supabaseRest("booking_payments", {
          method: "POST",
          requireWriteKey: true,
          body: paymentRecordToDbRow(initiated.paymentRecord),
        }),
        supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: {
            payment_status: nextBookingPaymentStatus,
            payment_plan: planBreakdown.effectiveBookingPlan,
            advance_percent: planBreakdown.advancePercent,
            amount_payable_now: planBreakdown.amountPayableNow,
            amount_paid: planBreakdown.amountPaid,
            remaining_balance: planBreakdown.remainingBalanceBefore,
            payment_provider: "cashfree_sandbox",
            razorpay_order_id: initiated.orderId,
            razorpay_signature_verified: false,
            payment_failure_reason: null,
            updated_at: initiated.now,
          },
        }),
        supabaseRest("booking_events", {
          method: "POST",
          requireWriteKey: true,
          body: createBookingEvent({
            bookingId: row.id,
            actorType: "customer",
            eventType: "payment_updated",
            summary: `Created Cashfree Sandbox order ${initiated.orderId} (${planBreakdown.attemptPlan}) for ₹${eligible.amountInr.toLocaleString("en-IN")}.`,
            previousStatus: row.payment_status,
            newStatus: nextBookingPaymentStatus,
            createdAt: initiated.now,
          }),
        }),
      ]);

      return {
        ok: true,
        orderId: initiated.orderId,
        cfOrderId: initiated.cfOrderId,
        paymentSessionId: initiated.paymentSessionId,
        amountInr: eligible.amountInr,
        amountPaise: eligible.amountPaise,
        totalAmount: planBreakdown.totalAmount,
        amountPaid: planBreakdown.amountPaid,
        remainingBalanceAfter: planBreakdown.remainingBalanceAfterPayment,
        paymentPlan: planBreakdown.attemptPlan,
        advancePercent: planBreakdown.advancePercent,
        currency: "INR",
        bookingReference: row.booking_reference,
        tripTitle: row.trip_title,
        payment: initiated.paymentRecord,
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const idx = store.bookings.findIndex((b) => b.id === input.bookingId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Booking not found." };
    }
    const found = store.bookings[idx];
    if (!isBookingOwner(found, input)) {
      return {
        ok: false,
        status: 403,
        error: "Access denied. Only the booking owner can initiate payment.",
      };
    }

    const linkedQuotation =
      found.booking_type === "custom_trip" && found.quotation_id
        ? store.quotations.find((q) => q.id === found.quotation_id) || null
        : null;

    const mappedCurrent = stripSensitiveBookingFields(found);
    const eligible = validateBookingPaymentEligibility(
      mappedCurrent,
      linkedQuotation,
      input.paymentPlan
    );
    if (!eligible.ok) {
      return eligible;
    }

    const { planBreakdown } = eligible;
    const initiated = await initiateWithGateway(
      mappedCurrent,
      planBreakdown.attemptPlan,
      eligible
    );
    if (!initiated.ok) {
      return initiated;
    }

    const prevPaymentStatus = found.payment_status;
    const nextBookingPaymentStatus: PaymentStatus =
      planBreakdown.amountPaid > 0 ? "partially_paid" : "pending";
    found.payment_status = nextBookingPaymentStatus;
    found.payment_plan = planBreakdown.effectiveBookingPlan;
    found.advance_percent = planBreakdown.advancePercent;
    found.amount_payable_now = planBreakdown.amountPayableNow;
    found.amount_paid = planBreakdown.amountPaid;
    found.remaining_balance = planBreakdown.remainingBalanceBefore;
    found.payment_provider = "cashfree_sandbox";
    found.gateway_order_id = initiated.orderId;
    found.payment_verified = false;
    found.payment_failure_reason = null;
    found.updated_at = initiated.now;
    found.history = [
      ...(found.history || []),
      createBookingEvent({
        bookingId: found.id,
        actorType: "customer",
        eventType: "payment_updated",
        summary: `Created Cashfree Sandbox order ${initiated.orderId} (${planBreakdown.attemptPlan}) for ₹${eligible.amountInr.toLocaleString("en-IN")}.`,
        previousStatus: prevPaymentStatus,
        newStatus: nextBookingPaymentStatus,
        createdAt: initiated.now,
      }),
    ];

    store.bookings[idx] = found;
    store.payments = [...(store.payments || []), initiated.paymentRecord];
    await writeLocalStore(store);

    return {
      ok: true,
      orderId: initiated.orderId,
      cfOrderId: initiated.cfOrderId,
      paymentSessionId: initiated.paymentSessionId,
      amountInr: eligible.amountInr,
      amountPaise: eligible.amountPaise,
      totalAmount: planBreakdown.totalAmount,
      amountPaid: planBreakdown.amountPaid,
      remainingBalanceAfter: planBreakdown.remainingBalanceAfterPayment,
      paymentPlan: planBreakdown.attemptPlan,
      advancePercent: planBreakdown.advancePercent,
      currency: "INR",
      bookingReference: found.booking_reference,
      tripTitle: found.trip_title,
      payment: initiated.paymentRecord,
    };
  });
}

export type CashfreeVerifyResult =
  | {
      ok: true;
      verified: boolean;
      idempotent: boolean;
      outcome: "success" | "failed" | "cancelled";
      bookingId: string;
      bookingReference: string;
      orderId: string;
      paymentId: string | null;
      paymentMethod?: string | null;
      reason?: string;
      booking: BookingRecord;
      payment: PaymentTransactionRecord | null;
    }
  | {
      ok: false;
      status: number;
      code?: string;
      bookingId?: string | null;
      orderId?: string | null;
      error: string;
    };

export async function verifyCashfreeOrderForBooking(input: {
  orderId: string;
  bookingIdHint?: string;
  requireOwnershipCheck?: boolean;
  visitorId?: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<CashfreeVerifyResult> {
  const cleanOrderId = sanitizeText(input.orderId || "", 80);
  const bookingHint = input.bookingIdHint ? sanitizeText(input.bookingIdHint, 80) : "";

  if (!cleanOrderId) {
    return {
      ok: false,
      status: 400,
      bookingId: bookingHint || null,
      error: "Cashfree orderId is required for verification.",
    };
  }

  // Always verify status directly against Cashfree Sandbox server API
  const [cfOrderRes, cfPaymentsRes] = await Promise.all([
    fetchCashfreeSandboxOrder(cleanOrderId),
    fetchCashfreeSandboxOrderPayments(cleanOrderId),
  ]);

  if (!cfOrderRes.ok) {
    return {
      ok: false,
      status: cfOrderRes.status,
      code: cfOrderRes.code,
      bookingId: bookingHint || null,
      orderId: cleanOrderId,
      error: cfOrderRes.error,
    };
  }

  const cfOrder = cfOrderRes.order;
  const cfPayments = cfPaymentsRes.ok ? cfPaymentsRes.payments : [];
  const successAttempt = cfPayments.find(
    (p) => (p.payment_status || "").toUpperCase() === "SUCCESS"
  );
  const latestAttempt = successAttempt || cfPayments[0] || null;
  const cfPaymentId = latestAttempt?.cf_payment_id
    ? String(latestAttempt.cf_payment_id)
    : cfOrder.cf_order_id
      ? String(cfOrder.cf_order_id)
      : null;
  const cfMethodGroup = latestAttempt?.payment_group
    ? `cashfree_${String(latestAttempt.payment_group).toLowerCase()}`
    : null;
  const cfOrderStatus = (cfOrder.order_status || "").toUpperCase();
  const cfAttemptStatus = (latestAttempt?.payment_status || "").toUpperCase();

  const isPaidOrder =
    cfOrderStatus === "PAID" &&
    (!cfPaymentsRes.ok || Boolean(successAttempt));
  const isCancelledAttempt =
    cfAttemptStatus === "USER_DROPPED" ||
    cfAttemptStatus === "CANCELLED" ||
    cfOrderStatus === "ACTIVE" ||
    cfOrderStatus === "TERMINATED";

  const now = new Date().toISOString();

  if (isSupabaseWriteConfigured()) {
    const pRes = await supabaseRest<DbPaymentRow[]>(
      `booking_payments?razorpay_order_id=eq.${encodeURIComponent(cleanOrderId)}&select=*`,
      { requireWriteKey: true }
    );
    const attemptDbRow = pRes.data?.[0] || null;
    const resolvedBookingId = attemptDbRow?.booking_id || bookingHint;

    if (!isValidUuid(resolvedBookingId)) {
      return {
        ok: false,
        status: 404,
        orderId: cleanOrderId,
        error: "Unable to match Cashfree order to a valid Tripora booking.",
      };
    }

    const [bRes, allPayRes] = await Promise.all([
      supabaseRest<DbBookingRow[]>(
        `bookings?id=eq.${encodeURIComponent(resolvedBookingId)}&select=*`,
        { requireWriteKey: true }
      ),
      supabaseRest<DbPaymentRow[]>(
        `booking_payments?booking_id=eq.${encodeURIComponent(resolvedBookingId)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
    ]);

    const row = bRes.data?.[0];
    if (!row) {
      return {
        ok: false,
        status: 404,
        bookingId: resolvedBookingId,
        orderId: cleanOrderId,
        error: "Booking not found for Cashfree order.",
      };
    }

    if (
      input.requireOwnershipCheck &&
      !isBookingOwner(row, {
        visitorId: input.visitorId || "",
        userId: input.userId,
        accessToken: input.accessToken,
      })
    ) {
      return {
        ok: false,
        status: 403,
        bookingId: row.id,
        orderId: cleanOrderId,
        error: "Access denied for this booking payment.",
      };
    }

    const mappedPayments = (allPayRes.data || []).map(mapDbPaymentToRecord);
    const attemptRow =
      mappedPayments.find((p) => p.order_id === cleanOrderId) ||
      (attemptDbRow ? mapDbPaymentToRecord(attemptDbRow) : null);

    if (!attemptRow && row.razorpay_order_id !== cleanOrderId) {
      return {
        ok: false,
        status: 400,
        bookingId: row.id,
        orderId: cleanOrderId,
        error: "Cashfree order ID does not belong to this booking.",
      };
    }

    const mappedCurrent = mapDbBookingToRecord(row, mappedPayments);

    // Idempotent replay: return verified state immediately without double-crediting balance
    if (attemptRow?.status === "verified") {
      return {
        ok: true,
        verified: true,
        idempotent: true,
        outcome: "success",
        bookingId: row.id,
        bookingReference: row.booking_reference,
        orderId: cleanOrderId,
        paymentId: attemptRow.payment_id || cfPaymentId,
        paymentMethod: attemptRow.payment_method || cfMethodGroup,
        booking: mappedCurrent,
        payment: attemptRow,
      };
    }

    const expectedAmountInr = attemptRow
      ? Math.round(Number(attemptRow.amount_inr))
      : Math.round(Number(mappedCurrent.amount_payable_now || row.total_amount));

    if (
      (cfOrder.order_currency || "INR").toUpperCase() !== "INR" ||
      Math.abs(Number(cfOrder.order_amount) - expectedAmountInr) > 0.01
    ) {
      const mismatchReason = `Cashfree order amount (${cfOrder.order_amount} ${cfOrder.order_currency}) mismatched server booking amount (₹${expectedAmountInr}).`;
      if (attemptRow) {
        await supabaseRest(
          `booking_payments?id=eq.${encodeURIComponent(attemptRow.id)}`,
          {
            method: "PATCH",
            requireWriteKey: true,
            body: {
              status: "failed",
              signature_verified: false,
              failure_code: "AMOUNT_MISMATCH",
              failure_reason: mismatchReason,
              updated_at: now,
            },
          }
        );
      }
      return {
        ok: false,
        status: 400,
        bookingId: row.id,
        orderId: cleanOrderId,
        error: mismatchReason,
      };
    }

    if (isPaidOrder) {
      if (isBookingFullyPaid(row.payment_status)) {
        return {
          ok: true,
          verified: true,
          idempotent: true,
          outcome: "success",
          bookingId: row.id,
          bookingReference: row.booking_reference,
          orderId: cleanOrderId,
          paymentId: cfPaymentId,
          paymentMethod: attemptRow?.payment_method || cfMethodGroup,
          booking: mappedCurrent,
          payment: attemptRow,
        };
      }

      const attemptPlan: PaymentAttemptPlan =
        attemptRow?.payment_plan || mappedCurrent.payment_plan || "full";
      const currentPaid = Math.max(0, Math.round(Number(mappedCurrent.amount_paid) || 0));
      const totalAmount = Math.round(Number(mappedCurrent.total_amount));
      const newAmountPaid = Math.min(totalAmount, currentPaid + expectedAmountInr);
      const newRemainingBalance = Math.max(0, totalAmount - newAmountPaid);
      const nextStatus: PaymentStatus =
        newRemainingBalance === 0 ? "paid" : "partially_paid";

      await Promise.all([
        attemptRow
          ? supabaseRest(
              `booking_payments?id=eq.${encodeURIComponent(attemptRow.id)}`,
              {
                method: "PATCH",
                requireWriteKey: true,
                body: {
                  razorpay_payment_id: cfPaymentId,
                  status: "verified",
                  signature_verified: true,
                  ...(cfMethodGroup && !attemptRow.payment_method
                    ? { payment_method: cfMethodGroup }
                    : {}),
                  failure_code: null,
                  failure_reason: null,
                  paid_at: now,
                  updated_at: now,
                },
              }
            )
          : Promise.resolve(),
        supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: {
            payment_status: nextStatus,
            payment_provider: "cashfree_sandbox",
            payment_plan:
              attemptPlan === "advance" || attemptPlan === "remaining_balance"
                ? "advance"
                : "full",
            amount_paid: newAmountPaid,
            remaining_balance: newRemainingBalance,
            amount_payable_now: newRemainingBalance,
            razorpay_order_id: cleanOrderId,
            razorpay_payment_id: cfPaymentId,
            razorpay_signature_verified: true,
            paid_at: now,
            payment_failure_reason: null,
            updated_at: now,
          },
        }),
        supabaseRest("booking_events", {
          method: "POST",
          requireWriteKey: true,
          body: createBookingEvent({
            bookingId: row.id,
            actorType: "system",
            eventType: "payment_updated",
            summary: `Cashfree Sandbox payment ${cfPaymentId || cleanOrderId} (${attemptPlan}) verified for ₹${expectedAmountInr.toLocaleString("en-IN")}. Remaining balance: ₹${newRemainingBalance.toLocaleString("en-IN")}.`,
            previousStatus: row.payment_status,
            newStatus: nextStatus,
            createdAt: now,
          }),
        }),
      ]);

      const updatedAttempt: PaymentTransactionRecord | null = attemptRow
        ? {
            ...attemptRow,
            payment_id: cfPaymentId,
            status: "verified",
            payment_verified: true,
            failure_code: null,
            failure_reason: null,
            paid_at: now,
            updated_at: now,
          }
        : null;
      const updatedBooking: BookingRecord = {
        ...mappedCurrent,
        payments: updatedAttempt
          ? mappedPayments.map((p) => (p.id === updatedAttempt.id ? updatedAttempt : p))
          : mappedPayments,
        payment_status: nextStatus,
        payment_provider: "cashfree_sandbox",
        payment_plan:
          attemptPlan === "advance" || attemptPlan === "remaining_balance"
            ? "advance"
            : "full",
        amount_paid: newAmountPaid,
        remaining_balance: newRemainingBalance,
        amount_payable_now: newRemainingBalance,
        gateway_order_id: cleanOrderId,
        gateway_payment_id: cfPaymentId,
        payment_verified: true,
        paid_at: now,
        payment_failure_reason: null,
        updated_at: now,
      };

      return {
        ok: true,
        verified: true,
        idempotent: false,
        outcome: "success",
        bookingId: row.id,
        bookingReference: row.booking_reference,
        orderId: cleanOrderId,
        paymentId: cfPaymentId,
        paymentMethod: attemptRow?.payment_method || cfMethodGroup,
        booking: updatedBooking,
        payment: updatedAttempt,
      };
    }

    // Payment failed, dropped, or incomplete at Cashfree Sandbox
    const currentPaid = Math.max(0, Math.round(Number(mappedCurrent.amount_paid) || 0));
    const outcomeType: "failed" | "cancelled" =
      cfAttemptStatus === "FAILED" ? "failed" : isCancelledAttempt ? "cancelled" : "failed";
    const attemptStatus: PaymentAttemptStatus =
      outcomeType === "cancelled" ? "cancelled" : "failed";
    const preservedStatus: PaymentStatus =
      currentPaid > 0 ? "partially_paid" : outcomeType === "cancelled" ? "pending" : "failed";
    const failureReason =
      sanitizeText(
        latestAttempt?.error_details?.error_description ||
          latestAttempt?.payment_message ||
          "",
        300
      ) ||
      (outcomeType === "cancelled"
        ? "Customer exited or did not finish payment in Cashfree Sandbox checkout."
        : `Cashfree Sandbox payment status: ${cfAttemptStatus || cfOrderStatus || "FAILED"}.`);

    await Promise.all([
      attemptRow
        ? supabaseRest(
            `booking_payments?id=eq.${encodeURIComponent(attemptRow.id)}`,
            {
              method: "PATCH",
              requireWriteKey: true,
              body: {
                razorpay_payment_id: cfPaymentId,
                status: attemptStatus,
                signature_verified: true,
                failure_code:
                  sanitizeText(
                    latestAttempt?.error_details?.error_code ||
                      cfAttemptStatus ||
                      cfOrderStatus,
                    60
                  ) || "CASHFREE_FAILED",
                failure_reason: failureReason,
                updated_at: now,
              },
            }
          )
        : Promise.resolve(),
      !isBookingFullyPaid(row.payment_status)
        ? supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
            method: "PATCH",
            requireWriteKey: true,
            body: {
              payment_status: preservedStatus,
              payment_provider: "cashfree_sandbox",
              razorpay_order_id: cleanOrderId,
              razorpay_payment_id: cfPaymentId || row.razorpay_payment_id || null,
              payment_failure_reason: failureReason,
              updated_at: now,
            },
          })
        : Promise.resolve(),
      supabaseRest("booking_events", {
        method: "POST",
        requireWriteKey: true,
        body: createBookingEvent({
          bookingId: row.id,
          actorType: "system",
          eventType: "payment_updated",
          summary: `Cashfree Sandbox ${attemptStatus} for order ${cleanOrderId}: ${failureReason}`,
          previousStatus: row.payment_status,
          newStatus: preservedStatus,
          createdAt: now,
        }),
      }),
    ]);

    return {
      ok: true,
      verified: false,
      idempotent: false,
      outcome: outcomeType,
      bookingId: row.id,
      bookingReference: row.booking_reference,
      orderId: cleanOrderId,
      paymentId: cfPaymentId,
      reason: failureReason,
      booking: {
        ...mappedCurrent,
        payment_status: preservedStatus,
        payment_provider: "cashfree_sandbox",
        gateway_order_id: cleanOrderId,
        payment_failure_reason: failureReason,
      },
      payment: attemptRow,
    };
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const paymentsList = store.payments || [];
    const attemptIdx = paymentsList.findIndex((p) => p.order_id === cleanOrderId);
    const attemptRow = attemptIdx >= 0 ? paymentsList[attemptIdx] : null;
    const resolvedBookingId = attemptRow?.booking_id || bookingHint;
    const idx = store.bookings.findIndex((b) => b.id === resolvedBookingId);
    if (idx === -1) {
      return {
        ok: false,
        status: 404,
        orderId: cleanOrderId,
        error: "Booking not found for Cashfree order.",
      };
    }

    const found = store.bookings[idx];
    if (
      input.requireOwnershipCheck &&
      !isBookingOwner(found, {
        visitorId: input.visitorId || "",
        userId: input.userId,
        accessToken: input.accessToken,
      })
    ) {
      return {
        ok: false,
        status: 403,
        bookingId: found.id,
        orderId: cleanOrderId,
        error: "Access denied for this booking payment.",
      };
    }

    if (!attemptRow && found.gateway_order_id !== cleanOrderId) {
      return {
        ok: false,
        status: 400,
        bookingId: found.id,
        orderId: cleanOrderId,
        error: "Cashfree order ID does not belong to this booking.",
      };
    }

    const allForBooking = paymentsList
      .filter((p) => p.booking_id === found.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    if (attemptRow?.status === "verified") {
      return {
        ok: true,
        verified: true,
        idempotent: true,
        outcome: "success",
        bookingId: found.id,
        bookingReference: found.booking_reference,
        orderId: cleanOrderId,
        paymentId: attemptRow.payment_id || cfPaymentId,
        paymentMethod: attemptRow.payment_method || cfMethodGroup,
        booking: { ...stripSensitiveBookingFields(found), payments: allForBooking },
        payment: attemptRow,
      };
    }

    const expectedAmountInr = attemptRow
      ? Math.round(Number(attemptRow.amount_inr))
      : Math.round(Number(found.amount_payable_now || found.total_amount));

    if (
      (cfOrder.order_currency || "INR").toUpperCase() !== "INR" ||
      Math.abs(Number(cfOrder.order_amount) - expectedAmountInr) > 0.01
    ) {
      const mismatchReason = `Cashfree order amount (${cfOrder.order_amount} ${cfOrder.order_currency}) mismatched server booking amount (₹${expectedAmountInr}).`;
      if (attemptIdx >= 0) {
        paymentsList[attemptIdx] = {
          ...paymentsList[attemptIdx],
          status: "failed",
          payment_verified: false,
          failure_code: "AMOUNT_MISMATCH",
          failure_reason: mismatchReason,
          updated_at: now,
        };
        store.payments = paymentsList;
        await writeLocalStore(store);
      }
      return {
        ok: false,
        status: 400,
        bookingId: found.id,
        orderId: cleanOrderId,
        error: mismatchReason,
      };
    }

    if (isPaidOrder) {
      if (isBookingFullyPaid(found.payment_status)) {
        return {
          ok: true,
          verified: true,
          idempotent: true,
          outcome: "success",
          bookingId: found.id,
          bookingReference: found.booking_reference,
          orderId: cleanOrderId,
          paymentId: cfPaymentId,
          paymentMethod: attemptRow?.payment_method || cfMethodGroup,
          booking: { ...stripSensitiveBookingFields(found), payments: allForBooking },
          payment: attemptRow,
        };
      }

      const attemptPlan: PaymentAttemptPlan =
        attemptRow?.payment_plan || found.payment_plan || "full";
      const currentPaid = Math.max(0, Math.round(Number(found.amount_paid) || 0));
      const totalAmount = Math.round(Number(found.total_amount));
      const newAmountPaid = Math.min(totalAmount, currentPaid + expectedAmountInr);
      const newRemainingBalance = Math.max(0, totalAmount - newAmountPaid);
      const nextStatus: PaymentStatus =
        newRemainingBalance === 0 ? "paid" : "partially_paid";

      const prevStatus = found.payment_status;
      found.payment_status = nextStatus;
      found.payment_provider = "cashfree_sandbox";
      found.payment_plan =
        attemptPlan === "advance" || attemptPlan === "remaining_balance"
          ? "advance"
          : "full";
      found.amount_paid = newAmountPaid;
      found.remaining_balance = newRemainingBalance;
      found.amount_payable_now = newRemainingBalance;
      found.gateway_order_id = cleanOrderId;
      found.gateway_payment_id = cfPaymentId;
      found.payment_verified = true;
      found.paid_at = now;
      found.payment_failure_reason = null;
      found.updated_at = now;
      found.history = [
        ...(found.history || []),
        createBookingEvent({
          bookingId: found.id,
          actorType: "system",
          eventType: "payment_updated",
          summary: `Cashfree Sandbox payment ${cfPaymentId || cleanOrderId} (${attemptPlan}) verified for ₹${expectedAmountInr.toLocaleString("en-IN")}. Remaining balance: ₹${newRemainingBalance.toLocaleString("en-IN")}.`,
          previousStatus: prevStatus,
          newStatus: nextStatus,
          createdAt: now,
        }),
      ];
      store.bookings[idx] = found;

      let updatedAttempt = attemptRow;
      if (attemptIdx >= 0) {
        updatedAttempt = {
          ...paymentsList[attemptIdx],
          payment_id: cfPaymentId,
          status: "verified",
          payment_verified: true,
          failure_code: null,
          failure_reason: null,
          paid_at: now,
          updated_at: now,
        };
        paymentsList[attemptIdx] = updatedAttempt;
      }
      store.payments = paymentsList;
      await writeLocalStore(store);

      const refreshedPayments = paymentsList
        .filter((p) => p.booking_id === found.id)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      return {
        ok: true,
        verified: true,
        idempotent: false,
        outcome: "success",
        bookingId: found.id,
        bookingReference: found.booking_reference,
        orderId: cleanOrderId,
        paymentId: cfPaymentId,
        paymentMethod: attemptRow?.payment_method || cfMethodGroup,
        booking: { ...stripSensitiveBookingFields(found), payments: refreshedPayments },
        payment: updatedAttempt,
      };
    }

    const currentPaid = Math.max(0, Math.round(Number(found.amount_paid) || 0));
    const outcomeType: "failed" | "cancelled" =
      cfAttemptStatus === "FAILED" ? "failed" : isCancelledAttempt ? "cancelled" : "failed";
    const attemptStatus: PaymentAttemptStatus =
      outcomeType === "cancelled" ? "cancelled" : "failed";
    const preservedStatus: PaymentStatus =
      currentPaid > 0 ? "partially_paid" : outcomeType === "cancelled" ? "pending" : "failed";
    const failureReason =
      sanitizeText(
        latestAttempt?.error_details?.error_description ||
          latestAttempt?.payment_message ||
          "",
        300
      ) ||
      (outcomeType === "cancelled"
        ? "Customer exited or did not finish payment in Cashfree Sandbox checkout."
        : `Cashfree Sandbox payment status: ${cfAttemptStatus || cfOrderStatus || "FAILED"}.`);

    const prevStatus = found.payment_status;
    found.payment_status = preservedStatus;
    found.payment_provider = "cashfree_sandbox";
    found.gateway_order_id = cleanOrderId;
    if (cfPaymentId) found.gateway_payment_id = cfPaymentId;
    found.payment_failure_reason = failureReason;
    found.updated_at = now;
    found.history = [
      ...(found.history || []),
      createBookingEvent({
        bookingId: found.id,
        actorType: "system",
        eventType: "payment_updated",
        summary: `Cashfree Sandbox ${attemptStatus} for order ${cleanOrderId}: ${failureReason}`,
        previousStatus: prevStatus,
        newStatus: preservedStatus,
        createdAt: now,
      }),
    ];
    store.bookings[idx] = found;

    let updatedAttempt = attemptRow;
    if (attemptIdx >= 0) {
      updatedAttempt = {
        ...paymentsList[attemptIdx],
        payment_id: cfPaymentId,
        status: attemptStatus,
        payment_verified: true,
        failure_code:
          sanitizeText(
            latestAttempt?.error_details?.error_code || cfAttemptStatus || cfOrderStatus,
            60
          ) || "CASHFREE_FAILED",
        failure_reason: failureReason,
        updated_at: now,
      };
      paymentsList[attemptIdx] = updatedAttempt;
    }
    store.payments = paymentsList;
    await writeLocalStore(store);

    const refreshedPayments = paymentsList
      .filter((p) => p.booking_id === found.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return {
      ok: true,
      verified: false,
      idempotent: false,
      outcome: outcomeType,
      bookingId: found.id,
      bookingReference: found.booking_reference,
      orderId: cleanOrderId,
      paymentId: cfPaymentId,
      reason: failureReason,
      booking: { ...stripSensitiveBookingFields(found), payments: refreshedPayments },
      payment: updatedAttempt,
    };
  });
}

interface CashfreeWebhookPayload {
  type?: string;
  event_time?: string;
  data?: {
    order?: {
      order_id?: string;
      order_amount?: number;
      order_currency?: string;
    };
    payment?: {
      cf_payment_id?: string | number;
      payment_status?: string;
    };
  };
}

export async function processCashfreeWebhookEvent(input: {
  rawBody: string;
  signature: string;
  timestamp: string;
}): Promise<
  | {
      ok: true;
      idempotent: boolean;
      eventType: string;
      orderId: string;
      outcome: "success" | "failed" | "cancelled";
      bookingId: string;
    }
  | { ok: false; status: number; code?: string; error: string }
> {
  const creds = getCashfreeSandboxCredentials();
  if (!creds.ok) {
    return creds;
  }

  const signatureValid = verifyCashfreeWebhookSignature({
    rawBody: input.rawBody,
    signature: input.signature,
    timestamp: input.timestamp,
    secretKey: creds.secretKey,
  });

  if (!signatureValid) {
    return {
      ok: false,
      status: 401,
      error: "Invalid Cashfree webhook signature.",
    };
  }

  let parsed: CashfreeWebhookPayload;
  try {
    parsed = JSON.parse(input.rawBody) as CashfreeWebhookPayload;
  } catch {
    return { ok: false, status: 400, error: "Invalid Cashfree webhook JSON payload." };
  }

  const eventType = sanitizeText(parsed.type || "WEBHOOK_EVENT", 80);
  const orderId = sanitizeText(parsed.data?.order?.order_id || "", 80);
  if (!orderId) {
    return {
      ok: false,
      status: 400,
      error: "Cashfree webhook payload is missing data.order.order_id.",
    };
  }

  // Delegate to authoritative Cashfree order/payment server verification (idempotent)
  const verified = await verifyCashfreeOrderForBooking({
    orderId,
    requireOwnershipCheck: false,
  });

  if (!verified.ok) {
    return verified;
  }

  return {
    ok: true,
    idempotent: verified.idempotent,
    eventType,
    orderId: verified.orderId,
    outcome: verified.outcome,
    bookingId: verified.bookingId,
  };
}


const VALID_DEMO_METHODS = new Set<DemoPaymentMethodId>([
  "upi_gpay",
  "upi_phonepe",
  "upi_paytm",
  "upi_other",
  "upi_id",
  "upi_qr",
  "card_credit",
  "card_debit",
  "net_banking",
  "wallet",
]);

export function isDemoPaymentModeAllowed(): boolean {
  const configuredUrl = (process.env.CASHFREE_API_BASE_URL || "").trim().toLowerCase();
  if (configuredUrl && !configuredUrl.includes("sandbox.cashfree.com")) {
    return false;
  }
  if ((process.env.TRIPORA_ALLOW_DEMO_PAYMENTS || "").trim().toLowerCase() === "false") {
    return false;
  }
  return true;
}

function buildDemoOutcomeResult(input: {
  currentBooking: BookingRecord;
  attemptPlan: PaymentAttemptPlan;
  amountInr: number;
  methodId: DemoPaymentMethodId;
  methodDetail?: string;
  outcome: DemoPaymentOutcome;
  failureReason?: string;
}) {
  const now = new Date().toISOString();
  const demoOrderId = `demo_ord_${crypto.randomBytes(6).toString("hex")}`;
  const demoPaymentId =
    input.outcome === "success" ? `demo_pay_${crypto.randomBytes(6).toString("hex")}` : null;
  const methodLabel = formatPaymentMethodLabel(input.methodId);
  const cleanDetail = input.methodDetail ? sanitizeText(input.methodDetail, 80) : "";
  const descriptor = cleanDetail ? `${methodLabel} (${cleanDetail})` : methodLabel;

  const currentPaid = Math.max(0, Math.round(Number(input.currentBooking.amount_paid) || 0));
  const totalAmount = Math.round(Number(input.currentBooking.total_amount) || 0);

  let nextBookingPaymentStatus: PaymentStatus;
  let newAmountPaid = currentPaid;
  let newRemainingBalance = Math.max(0, totalAmount - currentPaid);
  let attemptStatus: PaymentAttemptStatus;
  let eventSummary: string;
  let failureReason: string | null = null;
  let failureCode: string | null = null;

  if (input.outcome === "success") {
    newAmountPaid = Math.min(totalAmount, currentPaid + input.amountInr);
    newRemainingBalance = Math.max(0, totalAmount - newAmountPaid);
    nextBookingPaymentStatus = newRemainingBalance === 0 ? "paid" : "partially_paid";
    attemptStatus = "verified";
    eventSummary = `DEMO MODE: Simulated ${descriptor} payment (${input.attemptPlan}) succeeded for ₹${input.amountInr.toLocaleString("en-IN")}. Remaining balance: ₹${newRemainingBalance.toLocaleString("en-IN")}. No real funds transferred.`;
  } else if (input.outcome === "pending") {
    nextBookingPaymentStatus = currentPaid > 0 ? "partially_paid" : "pending";
    attemptStatus = "pending";
    failureReason = `DEMO MODE: Simulated ${descriptor} payment awaiting confirmation (no funds transferred).`;
    eventSummary = failureReason;
  } else {
    nextBookingPaymentStatus = currentPaid > 0 ? "partially_paid" : "failed";
    attemptStatus = "failed";
    failureCode = "DEMO_SIMULATED_FAILURE";
    failureReason =
      sanitizeText(input.failureReason || "", 240) ||
      `DEMO MODE: Simulated ${descriptor} payment declined / cancelled for testing.`;
    eventSummary = failureReason;
  }

  const nextPlan: PaymentPlan =
    input.attemptPlan === "advance" || input.attemptPlan === "remaining_balance"
      ? "advance"
      : "full";

  const paymentRow: PaymentTransactionRecord = {
    id: crypto.randomUUID(),
    booking_id: input.currentBooking.id,
    booking_reference: input.currentBooking.booking_reference,
    provider: "demo_mode",
    payment_method: input.methodId,
    is_demo: true,
    payment_plan: input.attemptPlan,
    order_id: demoOrderId,
    payment_id: demoPaymentId,
    amount_paise: Math.round(input.amountInr * 100),
    amount_inr: input.amountInr,
    currency: "INR",
    status: attemptStatus,
    payment_verified: false,
    failure_code: failureCode,
    failure_reason: failureReason,
    paid_at: input.outcome === "success" ? now : null,
    created_at: now,
    updated_at: now,
  };

  return {
    now,
    demoOrderId,
    demoPaymentId,
    descriptor,
    nextPlan,
    nextBookingPaymentStatus,
    newAmountPaid,
    newRemainingBalance,
    attemptStatus,
    eventSummary,
    failureReason,
    paymentRow,
  };
}

export interface DemoSessionCreateResult {
  ok: true;
  txnid: string;
  expMs: number;
  expiresAtIso: string;
  sig: string;
  simulatorPath: string;
  amountInr: number;
  totalAmount: number;
  amountPaid: number;
  remainingBalanceAfter: number;
  paymentPlan: PaymentAttemptPlan;
  advancePercent: number;
  bookingReference: string;
  tripTitle: string;
  methodId: DemoPaymentMethodId;
  payment: PaymentTransactionRecord;
}

export async function createDemoGatewaySession(input: {
  bookingId: string;
  paymentPlan?: PaymentAttemptPlan;
  methodId: DemoPaymentMethodId;
  methodDetail?: string;
  visitorId: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<
  | DemoSessionCreateResult
  | { ok: false; status: number; code?: string; error: string }
> {
  if (!isDemoPaymentModeAllowed()) {
    return {
      ok: false,
      status: 403,
      code: "DEMO_MODE_DISABLED_FOR_LIVE_ENV",
      error: "Demo checkout is disabled in live payment environment.",
    };
  }
  if (!isValidUuid(input.bookingId)) {
    return { ok: false, status: 400, error: "Invalid booking ID." };
  }
  if (!VALID_DEMO_METHODS.has(input.methodId)) {
    return { ok: false, status: 400, error: "Invalid demo payment method selected." };
  }

  const cleanDetail = input.methodDetail ? sanitizeText(input.methodDetail, 80) : "";

  const buildSessionPayload = (
    row: BookingRecord,
    eligible: {
      amountInr: number;
      amountPaise: number;
      planBreakdown: ReturnType<typeof calculatePaymentAmounts> & {
        attemptPlan: PaymentAttemptPlan;
        effectiveBookingPlan: PaymentPlan;
      };
    }
  ) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const expMs = nowMs + DEMO_SESSION_TTL_MS;
    const expiresAtIso = new Date(expMs).toISOString();
    const txnid = generateDemoTransactionRef();
    const sig = signDemoSimulatorToken(txnid, expMs);
    const simulatorPath = `/demo-simulator/${encodeURIComponent(txnid)}?s=${encodeURIComponent(sig)}&exp=${expMs}`;

    const paymentRow: PaymentTransactionRecord = {
      id: crypto.randomUUID(),
      booking_id: row.id,
      booking_reference: row.booking_reference,
      provider: "demo_mode",
      payment_method: input.methodId,
      is_demo: true,
      payment_plan: eligible.planBreakdown.attemptPlan,
      order_id: txnid,
      payment_id: null,
      amount_paise: eligible.amountPaise,
      amount_inr: eligible.amountInr,
      currency: "INR",
      status: "pending",
      payment_verified: false,
      failure_code: "AWAITING_SIMULATOR",
      failure_reason: cleanDetail
        ? `DEMO SESSION (${formatPaymentMethodLabel(input.methodId)} • ${cleanDetail}) awaiting simulator response.`
        : `DEMO SESSION (${formatPaymentMethodLabel(input.methodId)}) awaiting simulator response.`,
      paid_at: null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    return { nowIso, expMs, expiresAtIso, txnid, sig, simulatorPath, paymentRow };
  };

  if (isSupabaseWriteConfigured()) {
    const bRes = await supabaseRest<DbBookingRow[]>(
      `bookings?id=eq.${encodeURIComponent(input.bookingId)}&select=*`,
      { requireWriteKey: true }
    );
    if (bRes.ok && Array.isArray(bRes.data) && bRes.data.length > 0) {
      const row = bRes.data[0];
      if (!isBookingOwner(row, input)) {
        return { ok: false, status: 403, error: "Access denied for this booking checkout." };
      }

      const [linkedQuotation, existingPayments] = await Promise.all([
        row.quotation_id
          ? supabaseRest<TripQuotation[]>(
              `trip_quotations?id=eq.${encodeURIComponent(row.quotation_id)}&select=*`,
              { requireWriteKey: true }
            ).then((r) => (r.ok && r.data?.[0] ? r.data[0] : null))
          : Promise.resolve(null),
        supabaseRest<DbPaymentRow[]>(
          `booking_payments?booking_id=eq.${encodeURIComponent(row.id)}&select=*&order=created_at.desc`,
          { requireWriteKey: true }
        ).then((r) => (r.ok && Array.isArray(r.data) ? r.data.map(mapDbPaymentToRecord) : [])),
      ]);

      const mappedCurrent = mapDbBookingToRecord(row, existingPayments);
      const eligible = validateBookingPaymentEligibility(
        mappedCurrent,
        linkedQuotation,
        input.paymentPlan
      );
      if (!eligible.ok) {
        return eligible;
      }

      const { planBreakdown } = eligible;
      const { nowIso, expMs, expiresAtIso, txnid, sig, simulatorPath, paymentRow } =
        buildSessionPayload(mappedCurrent, eligible);

      const nextBookingStatus: PaymentStatus =
        planBreakdown.amountPaid > 0 ? "partially_paid" : "pending";

      await Promise.all([
        supabaseRest("booking_payments", {
          method: "POST",
          requireWriteKey: true,
          body: paymentRecordToDbRow(paymentRow),
        }),
        supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: {
            payment_status: nextBookingStatus,
            payment_provider: "demo_mode",
            payment_plan: planBreakdown.effectiveBookingPlan,
            advance_percent: planBreakdown.advancePercent,
            amount_payable_now: planBreakdown.amountPayableNow,
            amount_paid: planBreakdown.amountPaid,
            remaining_balance: planBreakdown.remainingBalanceBefore,
            razorpay_order_id: txnid,
            razorpay_signature_verified: false,
            payment_failure_reason: null,
            updated_at: nowIso,
          },
        }),
        supabaseRest("booking_events", {
          method: "POST",
          requireWriteKey: true,
          body: createBookingEvent({
            bookingId: row.id,
            actorType: "customer",
            eventType: "payment_updated",
            summary: `DEMO MODE: Created simulator session ${txnid} via ${formatPaymentMethodLabel(input.methodId)} for ₹${eligible.amountInr.toLocaleString("en-IN")}.`,
            previousStatus: row.payment_status,
            newStatus: nextBookingStatus,
            createdAt: nowIso,
          }),
        }),
      ]);

      return {
        ok: true,
        txnid,
        expMs,
        expiresAtIso,
        sig,
        simulatorPath,
        amountInr: eligible.amountInr,
        totalAmount: planBreakdown.totalAmount,
        amountPaid: planBreakdown.amountPaid,
        remainingBalanceAfter: planBreakdown.remainingBalanceAfterPayment,
        paymentPlan: planBreakdown.attemptPlan,
        advancePercent: planBreakdown.advancePercent,
        bookingReference: row.booking_reference,
        tripTitle: row.trip_title,
        methodId: input.methodId,
        payment: paymentRow,
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const idx = store.bookings.findIndex((b) => b.id === input.bookingId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Booking not found." };
    }
    const found = store.bookings[idx];
    if (!isBookingOwner(found, input)) {
      return { ok: false, status: 403, error: "Access denied for this booking checkout." };
    }

    const linkedQuotation = found.quotation_id
      ? store.quotations.find((q) => q.id === found.quotation_id) || null
      : null;
    const publicBooking = stripSensitiveBookingFields(found);
    const eligible = validateBookingPaymentEligibility(
      publicBooking,
      linkedQuotation,
      input.paymentPlan
    );
    if (!eligible.ok) {
      return eligible;
    }

    const { planBreakdown } = eligible;
    const { nowIso, expMs, expiresAtIso, txnid, sig, simulatorPath, paymentRow } =
      buildSessionPayload(publicBooking, eligible);

    const prevPaymentStatus = found.payment_status;
    const nextBookingStatus: PaymentStatus =
      planBreakdown.amountPaid > 0 ? "partially_paid" : "pending";
    found.payment_status = nextBookingStatus;
    found.payment_provider = "demo_mode";
    found.payment_plan = planBreakdown.effectiveBookingPlan;
    found.advance_percent = planBreakdown.advancePercent;
    found.amount_payable_now = planBreakdown.amountPayableNow;
    found.amount_paid = planBreakdown.amountPaid;
    found.remaining_balance = planBreakdown.remainingBalanceBefore;
    found.gateway_order_id = txnid;
    found.payment_verified = false;
    found.payment_failure_reason = null;
    found.updated_at = nowIso;
    found.history = [
      ...(found.history || []),
      createBookingEvent({
        bookingId: found.id,
        actorType: "customer",
        eventType: "payment_updated",
        summary: `DEMO MODE: Created simulator session ${txnid} via ${formatPaymentMethodLabel(input.methodId)} for ₹${eligible.amountInr.toLocaleString("en-IN")}.`,
        previousStatus: prevPaymentStatus,
        newStatus: nextBookingStatus,
        createdAt: nowIso,
      }),
    ];

    store.bookings[idx] = found;
    store.payments = [...(store.payments || []), paymentRow];
    await writeLocalStore(store);

    return {
      ok: true,
      txnid,
      expMs,
      expiresAtIso,
      sig,
      simulatorPath,
      amountInr: eligible.amountInr,
      totalAmount: planBreakdown.totalAmount,
      amountPaid: planBreakdown.amountPaid,
      remainingBalanceAfter: planBreakdown.remainingBalanceAfterPayment,
      paymentPlan: planBreakdown.attemptPlan,
      advancePercent: planBreakdown.advancePercent,
      bookingReference: found.booking_reference,
      tripTitle: found.trip_title,
      methodId: input.methodId,
      payment: paymentRow,
    };
  });
}

export interface DemoSimulatorSessionInfo {
  ok: true;
  txnid: string;
  bookingId: string;
  bookingReference: string;
  tripTitle: string;
  destinationName: string;
  amountInr: number;
  paymentPlan: PaymentAttemptPlan;
  paymentMethod: string;
  paymentMethodLabel: string;
  status: PaymentAttemptStatus;
  failureCode?: string | null;
  failureReason?: string | null;
  paymentId?: string | null;
  isFinalized: boolean;
  expiresAtIso: string;
  remainingSeconds: number;
}

export async function getDemoSimulatorSessionPublicInfo(input: {
  txnid: string;
  expMs: number;
  signature: string;
}): Promise<DemoSimulatorSessionInfo | { ok: false; status: number; code: string; error: string }> {
  const tokenCheck = verifyDemoSimulatorToken(input);
  if (!tokenCheck.ok) {
    return {
      ok: false,
      status: tokenCheck.code === "SESSION_EXPIRED" ? 410 : 403,
      code: tokenCheck.code,
      error: tokenCheck.error,
    };
  }

  const cleanTxn = sanitizeText(input.txnid, 80);

  const buildPublicInfo = (
    attempt: PaymentTransactionRecord,
    bookingRow: { booking_reference: string; trip_title: string; destination_name: string }
  ): DemoSimulatorSessionInfo | { ok: false; status: number; code: string; error: string } => {
    const createdMs = new Date(attempt.created_at).getTime();
    const effectiveExpMs = Number.isFinite(createdMs)
      ? Math.min(input.expMs, createdMs + DEMO_SESSION_TTL_MS + 5000)
      : input.expMs;
    const isFinalized =
      attempt.status === "verified" ||
      attempt.status === "failed" ||
      attempt.status === "cancelled";

    if (!isFinalized && Date.now() > effectiveExpMs) {
      return {
        ok: false,
        status: 410,
        code: "SESSION_EXPIRED",
        error: "This demo payment session has expired. Please start a new session from checkout.",
      };
    }

    const remainingSeconds = Math.max(0, Math.floor((effectiveExpMs - Date.now()) / 1000));
    return {
      ok: true,
      txnid: attempt.order_id,
      bookingId: attempt.booking_id,
      bookingReference: bookingRow.booking_reference,
      tripTitle: bookingRow.trip_title,
      destinationName: bookingRow.destination_name,
      amountInr: Math.round(Number(attempt.amount_inr) || 0),
      paymentPlan: attempt.payment_plan || "full",
      paymentMethod: attempt.payment_method || "upi_qr",
      paymentMethodLabel: formatPaymentMethodLabel(attempt.payment_method),
      status: attempt.status,
      failureCode: attempt.failure_code ?? null,
      failureReason: attempt.failure_reason ?? null,
      paymentId: attempt.payment_id ?? null,
      isFinalized,
      expiresAtIso: new Date(effectiveExpMs).toISOString(),
      remainingSeconds,
    };
  };

  if (isSupabaseWriteConfigured()) {
    const pRes = await supabaseRest<DbPaymentRow[]>(
      `booking_payments?razorpay_order_id=eq.${encodeURIComponent(cleanTxn)}&is_demo=eq.true&select=*`,
      { requireWriteKey: true }
    );
    const dbAttempt = pRes.data?.[0];
    if (dbAttempt) {
      const bRes = await supabaseRest<Array<{ booking_reference: string; trip_title: string; destination_name: string }>>(
        `bookings?id=eq.${encodeURIComponent(dbAttempt.booking_id)}&select=booking_reference,trip_title,destination_name`,
        { requireWriteKey: true }
      );
      const bRow = bRes.data?.[0];
      if (!bRow) {
        return { ok: false, status: 404, code: "BOOKING_NOT_FOUND", error: "Booking not found for this transaction." };
      }
      return buildPublicInfo(mapDbPaymentToRecord(dbAttempt), bRow);
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const attempt = (store.payments || []).find(
      (p) => p.order_id === cleanTxn && Boolean(p.is_demo || p.provider === "demo_mode")
    );
    if (!attempt) {
      return {
        ok: false,
        status: 404,
        code: "SESSION_NOT_FOUND",
        error: "Demo transaction reference not found.",
      };
    }
    const found = store.bookings.find((b) => b.id === attempt.booking_id);
    if (!found) {
      return { ok: false, status: 404, code: "BOOKING_NOT_FOUND", error: "Booking not found." };
    }
    return buildPublicInfo(attempt, found);
  });
}

export async function submitDemoSimulatorOutcome(input: {
  txnid: string;
  expMs: number;
  signature: string;
  otp: string;
  simulatorStatus: "SUCCESS" | "PENDING" | "USER_DROPPED" | "FAILED";
}): Promise<
  | {
      ok: true;
      txnid: string;
      paymentId: string | null;
      bookingId: string;
      bookingReference: string;
      simulatorStatus: "SUCCESS" | "PENDING" | "USER_DROPPED" | "FAILED";
      paymentStatus: PaymentStatus;
      amountInr: number;
      paymentMethodLabel: string;
      paidAt: string | null;
      message: string;
    }
  | { ok: false; status: number; code: string; error: string }
> {
  if (!isDemoPaymentModeAllowed()) {
    return {
      ok: false,
      status: 403,
      code: "DEMO_MODE_DISABLED_FOR_LIVE_ENV",
      error: "Demo payment simulator is disabled in live payment environment.",
    };
  }

  const tokenCheck = verifyDemoSimulatorToken(input);
  if (!tokenCheck.ok) {
    return {
      ok: false,
      status: tokenCheck.code === "SESSION_EXPIRED" ? 410 : 403,
      code: tokenCheck.code,
      error: tokenCheck.error,
    };
  }

  if ((input.otp || "").trim() !== DEMO_GATEWAY_OTP) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_DEMO_OTP",
      error: `Invalid demo OTP. Enter the public demo OTP ${DEMO_GATEWAY_OTP} to proceed.`,
    };
  }

  if (
    input.simulatorStatus !== "SUCCESS" &&
    input.simulatorStatus !== "PENDING" &&
    input.simulatorStatus !== "USER_DROPPED" &&
    input.simulatorStatus !== "FAILED"
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_STATUS",
      error: "Simulator status must be SUCCESS, PENDING, USER_DROPPED, or FAILED.",
    };
  }

  const cleanTxn = sanitizeText(input.txnid, 80);
  const now = new Date().toISOString();

  const computeOutcomeUpdate = (
    row: BookingRecord,
    attemptRow: PaymentTransactionRecord
  ) => {
    const attemptInr = Math.round(Number(attemptRow.amount_inr) || 0);
    const totalAmount = Math.round(Number(row.total_amount) || 0);
    const currentPaid = Math.max(0, Math.round(Number(row.amount_paid) || 0));
    const methodLabel = formatPaymentMethodLabel(attemptRow.payment_method);
    const attemptPlan: PaymentAttemptPlan = attemptRow.payment_plan || "full";
    const nextPlan: PaymentPlan =
      attemptPlan === "advance" || attemptPlan === "remaining_balance" ? "advance" : "full";

    if (input.simulatorStatus === "SUCCESS") {
      const newAmountPaid = Math.min(totalAmount, currentPaid + attemptInr);
      const newRemainingBalance = Math.max(0, totalAmount - newAmountPaid);
      const nextBookingPaymentStatus: PaymentStatus =
        newRemainingBalance === 0 ? "paid" : "partially_paid";
      const demoPaymentId = generateDemoPaymentReceiptRef();
      return {
        attemptStatus: "verified" as PaymentAttemptStatus,
        failureCode: "SUCCESS",
        failureReason: null,
        demoPaymentId,
        paidAt: now,
        nextBookingPaymentStatus,
        newAmountPaid,
        newRemainingBalance,
        nextPlan,
        methodLabel,
        attemptInr,
        summary: `DEMO SIMULATOR (OTP Verified): ${methodLabel} transaction ${cleanTxn} completed (SUCCESS) for ₹${attemptInr.toLocaleString("en-IN")}. Remaining balance: ₹${newRemainingBalance.toLocaleString("en-IN")}.`,
        message: "Demo payment completed (SUCCESS). Booking updated in database.",
      };
    }

    if (input.simulatorStatus === "PENDING") {
      const nextBookingPaymentStatus: PaymentStatus =
        currentPaid > 0 ? "partially_paid" : "pending";
      return {
        attemptStatus: "pending" as PaymentAttemptStatus,
        failureCode: "PENDING",
        failureReason: `DEMO SIMULATOR: ${methodLabel} payment is PENDING confirmation (no funds debited).`,
        demoPaymentId: null,
        paidAt: null,
        nextBookingPaymentStatus,
        newAmountPaid: currentPaid,
        newRemainingBalance: Math.max(0, totalAmount - currentPaid),
        nextPlan,
        methodLabel,
        attemptInr,
        summary: `DEMO SIMULATOR: ${methodLabel} transaction ${cleanTxn} marked PENDING confirmation.`,
        message: "Demo payment recorded as PENDING. You can re-check status or complete it anytime.",
      };
    }

    if (input.simulatorStatus === "USER_DROPPED") {
      const nextBookingPaymentStatus: PaymentStatus =
        currentPaid > 0 ? "partially_paid" : "pending";
      return {
        attemptStatus: "cancelled" as PaymentAttemptStatus,
        failureCode: "USER_DROPPED",
        failureReason: `DEMO SIMULATOR: Customer dropped/cancelled ${methodLabel} transaction (${cleanTxn}). Booking preserved.`,
        demoPaymentId: null,
        paidAt: null,
        nextBookingPaymentStatus,
        newAmountPaid: currentPaid,
        newRemainingBalance: Math.max(0, totalAmount - currentPaid),
        nextPlan,
        methodLabel,
        attemptInr,
        summary: `DEMO SIMULATOR: ${methodLabel} transaction ${cleanTxn} USER_DROPPED by user. Booking remains preserved.`,
        message: "Payment cancelled (USER_DROPPED). Booking preserved for retry.",
      };
    }

    const nextBookingPaymentStatus: PaymentStatus =
      currentPaid > 0 ? "partially_paid" : "failed";
    return {
      attemptStatus: "failed" as PaymentAttemptStatus,
      failureCode: "FAILED",
      failureReason: `DEMO SIMULATOR: ${methodLabel} transaction ${cleanTxn} simulated as FAILED (no funds debited).`,
      demoPaymentId: null,
      paidAt: null,
      nextBookingPaymentStatus,
      newAmountPaid: currentPaid,
      newRemainingBalance: Math.max(0, totalAmount - currentPaid),
      nextPlan,
      methodLabel,
      attemptInr,
      summary: `DEMO SIMULATOR: ${methodLabel} transaction ${cleanTxn} marked FAILED.`,
      message: "Demo payment recorded as FAILED. You can retry payment anytime.",
    };
  };

  if (isSupabaseWriteConfigured()) {
    const pRes = await supabaseRest<DbPaymentRow[]>(
      `booking_payments?razorpay_order_id=eq.${encodeURIComponent(cleanTxn)}&is_demo=eq.true&select=*`,
      { requireWriteKey: true }
    );
    const dbAttempt = pRes.data?.[0];
    if (dbAttempt) {
      const attempt = mapDbPaymentToRecord(dbAttempt);
      const createdMs = new Date(attempt.created_at).getTime();
      if (Number.isFinite(createdMs) && Date.now() > createdMs + DEMO_SESSION_TTL_MS + 5000) {
        return {
          ok: false,
          status: 410,
          code: "SESSION_EXPIRED",
          error: "This demo payment session has expired. Please start a new session from checkout.",
        };
      }

      if (
        attempt.status === "verified" ||
        attempt.status === "failed" ||
        attempt.status === "cancelled"
      ) {
        return {
          ok: false,
          status: 409,
          code: "ALREADY_FINALIZED",
          error: `This demo transaction (${cleanTxn}) has already been finalized as ${attempt.failure_code || attempt.status.toUpperCase()}. Start a new attempt from checkout to retry.`,
        };
      }

      const [bRes, allPayRes] = await Promise.all([
        supabaseRest<DbBookingRow[]>(
          `bookings?id=eq.${encodeURIComponent(attempt.booking_id)}&select=*`,
          { requireWriteKey: true }
        ),
        supabaseRest<DbPaymentRow[]>(
          `booking_payments?booking_id=eq.${encodeURIComponent(attempt.booking_id)}&select=*&order=created_at.desc`,
          { requireWriteKey: true }
        ),
      ]);

      const bRow = bRes.data?.[0];
      if (!bRow) {
        return { ok: false, status: 404, code: "BOOKING_NOT_FOUND", error: "Booking not found." };
      }
      if (bRow.booking_status === "cancelled" || bRow.booking_status === "rejected") {
        return { ok: false, status: 400, code: "BOOKING_CLOSED", error: "Cancelled or rejected bookings cannot accept payment." };
      }
      if (input.simulatorStatus === "SUCCESS" && isBookingFullyPaid(bRow.payment_status)) {
        return {
          ok: false,
          status: 409,
          code: "ALREADY_PAID",
          error: "This booking has already been paid in full.",
        };
      }

      const mappedCurrent = mapDbBookingToRecord(
        bRow,
        (allPayRes.data || []).map(mapDbPaymentToRecord)
      );
      const upd = computeOutcomeUpdate(mappedCurrent, attempt);

      const bookingPatch: Record<string, unknown> = {
        payment_status: upd.nextBookingPaymentStatus,
        payment_provider: "demo_mode",
        payment_plan: upd.nextPlan,
        amount_paid: upd.newAmountPaid,
        remaining_balance: upd.newRemainingBalance,
        amount_payable_now: upd.newRemainingBalance,
        razorpay_order_id: cleanTxn,
        razorpay_signature_verified: false,
        payment_failure_reason: upd.failureReason,
        updated_at: now,
      };
      if (input.simulatorStatus === "SUCCESS" && upd.demoPaymentId) {
        bookingPatch.razorpay_payment_id = upd.demoPaymentId;
        bookingPatch.paid_at = now;
      }

      await Promise.all([
        supabaseRest(`booking_payments?id=eq.${encodeURIComponent(attempt.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: {
            razorpay_payment_id: upd.demoPaymentId,
            status: upd.attemptStatus,
            signature_verified: false,
            failure_code: upd.failureCode,
            failure_reason: upd.failureReason,
            paid_at: upd.paidAt,
            updated_at: now,
          },
        }),
        supabaseRest(`bookings?id=eq.${encodeURIComponent(bRow.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: bookingPatch,
        }),
        supabaseRest("booking_events", {
          method: "POST",
          requireWriteKey: true,
          body: createBookingEvent({
            bookingId: bRow.id,
            actorType: "customer",
            eventType: "payment_updated",
            summary: upd.summary,
            previousStatus: bRow.payment_status,
            newStatus: upd.nextBookingPaymentStatus,
            createdAt: now,
          }),
        }),
      ]);

      return {
        ok: true,
        txnid: cleanTxn,
        paymentId: upd.demoPaymentId,
        bookingId: bRow.id,
        bookingReference: bRow.booking_reference,
        simulatorStatus: input.simulatorStatus,
        paymentStatus: upd.nextBookingPaymentStatus,
        amountInr: upd.attemptInr,
        paymentMethodLabel: upd.methodLabel,
        paidAt: upd.paidAt,
        message: upd.message,
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const paymentsList = store.payments || [];
    const attemptIdx = paymentsList.findIndex(
      (p) => p.order_id === cleanTxn && Boolean(p.is_demo || p.provider === "demo_mode")
    );
    if (attemptIdx === -1) {
      return { ok: false, status: 404, code: "SESSION_NOT_FOUND", error: "Demo transaction reference not found." };
    }
    const attempt = paymentsList[attemptIdx];
    const createdMs = new Date(attempt.created_at).getTime();
    if (Number.isFinite(createdMs) && Date.now() > createdMs + DEMO_SESSION_TTL_MS + 5000) {
      return {
        ok: false,
        status: 410,
        code: "SESSION_EXPIRED",
        error: "This demo payment session has expired. Please start a new session from checkout.",
      };
    }
    if (
      attempt.status === "verified" ||
      attempt.status === "failed" ||
      attempt.status === "cancelled"
    ) {
      return {
        ok: false,
        status: 409,
        code: "ALREADY_FINALIZED",
        error: `This demo transaction (${cleanTxn}) has already been finalized as ${attempt.failure_code || attempt.status.toUpperCase()}.`,
      };
    }

    const bIdx = store.bookings.findIndex((b) => b.id === attempt.booking_id);
    if (bIdx === -1) {
      return { ok: false, status: 404, code: "BOOKING_NOT_FOUND", error: "Booking not found." };
    }
    const found = store.bookings[bIdx];
    if (found.booking_status === "cancelled" || found.booking_status === "rejected") {
      return { ok: false, status: 400, code: "BOOKING_CLOSED", error: "Cancelled or rejected bookings cannot accept payment." };
    }
    if (input.simulatorStatus === "SUCCESS" && isBookingFullyPaid(found.payment_status)) {
      return { ok: false, status: 409, code: "ALREADY_PAID", error: "This booking has already been paid in full." };
    }

    const upd = computeOutcomeUpdate(stripSensitiveBookingFields(found), attempt);
    const prevStatus = found.payment_status;
    found.payment_status = upd.nextBookingPaymentStatus;
    found.payment_provider = "demo_mode";
    found.payment_plan = upd.nextPlan;
    found.amount_paid = upd.newAmountPaid;
    found.remaining_balance = upd.newRemainingBalance;
    found.amount_payable_now = upd.newRemainingBalance;
    found.gateway_order_id = cleanTxn;
    found.payment_verified = false;
    found.payment_failure_reason = upd.failureReason;
    if (input.simulatorStatus === "SUCCESS" && upd.demoPaymentId) {
      found.gateway_payment_id = upd.demoPaymentId;
      found.paid_at = now;
    }
    found.updated_at = now;
    found.history = [
      ...(found.history || []),
      createBookingEvent({
        bookingId: found.id,
        actorType: "customer",
        eventType: "payment_updated",
        summary: upd.summary,
        previousStatus: prevStatus,
        newStatus: upd.nextBookingPaymentStatus,
        createdAt: now,
      }),
    ];

    paymentsList[attemptIdx] = {
      ...attempt,
      payment_id: upd.demoPaymentId,
      status: upd.attemptStatus,
      payment_verified: false,
      failure_code: upd.failureCode,
      failure_reason: upd.failureReason,
      paid_at: upd.paidAt,
      updated_at: now,
    };
    store.bookings[bIdx] = found;
    store.payments = paymentsList;
    await writeLocalStore(store);

    return {
      ok: true,
      txnid: cleanTxn,
      paymentId: upd.demoPaymentId,
      bookingId: found.id,
      bookingReference: found.booking_reference,
      simulatorStatus: input.simulatorStatus,
      paymentStatus: upd.nextBookingPaymentStatus,
      amountInr: upd.attemptInr,
      paymentMethodLabel: upd.methodLabel,
      paidAt: upd.paidAt,
      message: upd.message,
    };
  });
}

export async function getDemoCheckoutSessionStatus(input: {
  bookingId: string;
  txnid: string;
  visitorId: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<
  | {
      ok: true;
      txnid: string;
      attemptStatus: PaymentAttemptStatus;
      failureCode: string | null;
      failureReason: string | null;
      paymentId: string | null;
      simulatorState: "AWAITING" | "SUCCESS" | "PENDING" | "USER_DROPPED" | "FAILED" | "EXPIRED";
      booking: BookingRecord;
    }
  | { ok: false; status: number; error: string }
> {
  if (!isValidUuid(input.bookingId)) {
    return { ok: false, status: 400, error: "Invalid booking ID." };
  }
  const cleanTxn = sanitizeText(input.txnid, 80);
  if (!cleanTxn) {
    return { ok: false, status: 400, error: "Transaction reference is required." };
  }

  const resolveState = (attempt: PaymentTransactionRecord) => {
    if (attempt.status === "verified") return "SUCCESS" as const;
    if (attempt.status === "cancelled" || attempt.failure_code === "USER_DROPPED") {
      return "USER_DROPPED" as const;
    }
    if (attempt.status === "failed") return "FAILED" as const;
    if (attempt.failure_code === "PENDING") return "PENDING" as const;
    const createdMs = new Date(attempt.created_at).getTime();
    if (Number.isFinite(createdMs) && Date.now() > createdMs + DEMO_SESSION_TTL_MS + 5000) {
      return "EXPIRED" as const;
    }
    return "AWAITING" as const;
  };

  if (isSupabaseWriteConfigured()) {
    const [bRes, allPayRes] = await Promise.all([
      supabaseRest<DbBookingRow[]>(
        `bookings?id=eq.${encodeURIComponent(input.bookingId)}&select=*`,
        { requireWriteKey: true }
      ),
      supabaseRest<DbPaymentRow[]>(
        `booking_payments?booking_id=eq.${encodeURIComponent(input.bookingId)}&select=*&order=created_at.desc`,
        { requireWriteKey: true }
      ),
    ]);

    if (bRes.ok && Array.isArray(bRes.data) && bRes.data.length > 0) {
      const row = bRes.data[0];
      if (!isBookingOwner(row, input)) {
        return { ok: false, status: 403, error: "Access denied for this booking session." };
      }
      const payments = (allPayRes.data || []).map(mapDbPaymentToRecord);
      const attempt = payments.find((p) => p.order_id === cleanTxn);
      if (!attempt) {
        return { ok: false, status: 404, error: "Demo transaction reference not found." };
      }
      return {
        ok: true,
        txnid: cleanTxn,
        attemptStatus: attempt.status,
        failureCode: attempt.failure_code ?? null,
        failureReason: attempt.failure_reason ?? null,
        paymentId: attempt.payment_id ?? null,
        simulatorState: resolveState(attempt),
        booking: mapDbBookingToRecord(row, payments),
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const found = store.bookings.find((b) => b.id === input.bookingId);
    if (!found) {
      return { ok: false, status: 404, error: "Booking not found." };
    }
    if (!isBookingOwner(found, input)) {
      return { ok: false, status: 403, error: "Access denied for this booking session." };
    }
    const payments = (store.payments || [])
      .filter((p) => p.booking_id === found.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const attempt = payments.find((p) => p.order_id === cleanTxn);
    if (!attempt) {
      return { ok: false, status: 404, error: "Demo transaction reference not found." };
    }
    return {
      ok: true,
      txnid: cleanTxn,
      attemptStatus: attempt.status,
      failureCode: attempt.failure_code ?? null,
      failureReason: attempt.failure_reason ?? null,
      paymentId: attempt.payment_id ?? null,
      simulatorState: resolveState(attempt),
      booking: { ...stripSensitiveBookingFields(found), payments },
    };
  });
}

export async function processDemoPaymentForBooking(input: {
  bookingId: string;
  paymentPlan?: PaymentAttemptPlan;
  methodId: DemoPaymentMethodId;
  methodDetail?: string;
  outcome: DemoPaymentOutcome;
  failureReason?: string;
  visitorId: string;
  userId?: string | null;
  accessToken?: string | null;
}): Promise<
  | {
      ok: true;
      booking: BookingRecord;
      payment: PaymentTransactionRecord;
      descriptor: string;
    }
  | { ok: false; status: number; code?: string; error: string }
> {
  if (!isDemoPaymentModeAllowed()) {
    return {
      ok: false,
      status: 403,
      code: "DEMO_MODE_DISABLED_FOR_LIVE_ENV",
      error: "Demo checkout is disabled when live payment keys are configured.",
    };
  }
  if (!isValidUuid(input.bookingId)) {
    return { ok: false, status: 400, error: "Invalid booking ID." };
  }
  if (!VALID_DEMO_METHODS.has(input.methodId)) {
    return { ok: false, status: 400, error: "Invalid demo payment method selected." };
  }
  if (input.outcome !== "success" && input.outcome !== "failed" && input.outcome !== "pending") {
    return { ok: false, status: 400, error: "Invalid demo outcome requested." };
  }

  if (isSupabaseWriteConfigured()) {
    const bRes = await supabaseRest<DbBookingRow[]>(
      `bookings?id=eq.${encodeURIComponent(input.bookingId)}&select=*`,
      { requireWriteKey: true }
    );
    if (bRes.ok && Array.isArray(bRes.data) && bRes.data.length > 0) {
      const row = bRes.data[0];
      if (!isBookingOwner(row, input)) {
        return { ok: false, status: 403, error: "Access denied for this booking checkout." };
      }

      const [linkedQuotation, existingPayments] = await Promise.all([
        row.quotation_id
          ? supabaseRest<TripQuotation[]>(
              `trip_quotations?id=eq.${encodeURIComponent(row.quotation_id)}&select=*`,
              { requireWriteKey: true }
            ).then((r) => (r.ok && r.data?.[0] ? r.data[0] : null))
          : Promise.resolve(null),
        supabaseRest<DbPaymentRow[]>(
          `booking_payments?booking_id=eq.${encodeURIComponent(row.id)}&select=*&order=created_at.desc`,
          { requireWriteKey: true }
        ).then((r) => (r.ok && Array.isArray(r.data) ? r.data.map(mapDbPaymentToRecord) : [])),
      ]);

      const mappedCurrent = mapDbBookingToRecord(row, existingPayments);
      const eligible = validateBookingPaymentEligibility(
        mappedCurrent,
        linkedQuotation,
        input.paymentPlan
      );
      if (!eligible.ok) {
        return eligible;
      }

      const outcomeData = buildDemoOutcomeResult({
        currentBooking: mappedCurrent,
        attemptPlan: eligible.planBreakdown.attemptPlan,
        amountInr: eligible.amountInr,
        methodId: input.methodId,
        methodDetail: input.methodDetail,
        outcome: input.outcome,
        failureReason: input.failureReason,
      });

      const bookingPatch: Record<string, unknown> = {
        payment_status: outcomeData.nextBookingPaymentStatus,
        payment_provider: "demo_mode",
        payment_plan: outcomeData.nextPlan,
        amount_paid: outcomeData.newAmountPaid,
        remaining_balance: outcomeData.newRemainingBalance,
        amount_payable_now: outcomeData.newRemainingBalance,
        razorpay_order_id: outcomeData.demoOrderId,
        razorpay_signature_verified: false,
        payment_failure_reason:
          input.outcome === "success" ? null : outcomeData.failureReason,
        updated_at: outcomeData.now,
      };
      if (input.outcome === "success") {
        bookingPatch.razorpay_payment_id = outcomeData.demoPaymentId;
        bookingPatch.paid_at = outcomeData.now;
      }

      await Promise.all([
        supabaseRest("booking_payments", {
          method: "POST",
          requireWriteKey: true,
          body: paymentRecordToDbRow(outcomeData.paymentRow),
        }),
        supabaseRest(`bookings?id=eq.${encodeURIComponent(row.id)}`, {
          method: "PATCH",
          requireWriteKey: true,
          body: bookingPatch,
        }),
        supabaseRest("booking_events", {
          method: "POST",
          requireWriteKey: true,
          body: createBookingEvent({
            bookingId: row.id,
            actorType: "customer",
            eventType: "payment_updated",
            summary: outcomeData.eventSummary,
            previousStatus: row.payment_status,
            newStatus: outcomeData.nextBookingPaymentStatus,
            createdAt: outcomeData.now,
          }),
        }),
      ]);

      const updatedBooking: BookingRecord = {
        ...mappedCurrent,
        payments: [outcomeData.paymentRow, ...existingPayments],
        payment_status: outcomeData.nextBookingPaymentStatus,
        payment_provider: "demo_mode",
        payment_plan: outcomeData.nextPlan,
        amount_paid: outcomeData.newAmountPaid,
        remaining_balance: outcomeData.newRemainingBalance,
        amount_payable_now: outcomeData.newRemainingBalance,
        gateway_order_id: outcomeData.demoOrderId,
        gateway_payment_id:
          input.outcome === "success"
            ? outcomeData.demoPaymentId
            : mappedCurrent.gateway_payment_id,
        payment_verified: false,
        paid_at: input.outcome === "success" ? outcomeData.now : mappedCurrent.paid_at,
        payment_failure_reason:
          input.outcome === "success" ? null : outcomeData.failureReason,
        updated_at: outcomeData.now,
      };

      return {
        ok: true,
        booking: updatedBooking,
        payment: outcomeData.paymentRow,
        descriptor: outcomeData.descriptor,
      };
    }
  }

  return withStoreLock(async () => {
    const store = await readLocalStore();
    const idx = store.bookings.findIndex((b) => b.id === input.bookingId);
    if (idx === -1) {
      return { ok: false, status: 404, error: "Booking not found." };
    }

    const found = store.bookings[idx];
    if (!isBookingOwner(found, input)) {
      return { ok: false, status: 403, error: "Access denied for this booking checkout." };
    }

    const linkedQuotation = found.quotation_id
      ? store.quotations.find((q) => q.id === found.quotation_id) || null
      : null;

    const existingPayments = (store.payments || [])
      .filter((p) => p.booking_id === found.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const publicBooking: BookingRecord = {
      ...stripSensitiveBookingFields(found),
      payments: existingPayments,
    };

    const eligible = validateBookingPaymentEligibility(
      publicBooking,
      linkedQuotation,
      input.paymentPlan
    );
    if (!eligible.ok) {
      return eligible;
    }

    const outcomeData = buildDemoOutcomeResult({
      currentBooking: publicBooking,
      attemptPlan: eligible.planBreakdown.attemptPlan,
      amountInr: eligible.amountInr,
      methodId: input.methodId,
      methodDetail: input.methodDetail,
      outcome: input.outcome,
      failureReason: input.failureReason,
    });

    const prevPaymentStatus = found.payment_status;
    found.payment_status = outcomeData.nextBookingPaymentStatus;
    found.payment_provider = "demo_mode";
    found.payment_plan = outcomeData.nextPlan;
    found.amount_paid = outcomeData.newAmountPaid;
    found.remaining_balance = outcomeData.newRemainingBalance;
    found.amount_payable_now = outcomeData.newRemainingBalance;
    found.gateway_order_id = outcomeData.demoOrderId;
    found.payment_verified = false;
    if (input.outcome === "success") {
      found.gateway_payment_id = outcomeData.demoPaymentId;
      found.paid_at = outcomeData.now;
      found.payment_failure_reason = null;
    } else {
      found.payment_failure_reason = outcomeData.failureReason;
    }
    found.updated_at = outcomeData.now;
    found.history = [
      ...(found.history || []),
      createBookingEvent({
        bookingId: found.id,
        actorType: "customer",
        eventType: "payment_updated",
        summary: outcomeData.eventSummary,
        previousStatus: prevPaymentStatus,
        newStatus: outcomeData.nextBookingPaymentStatus,
        createdAt: outcomeData.now,
      }),
    ];

    store.bookings[idx] = found;
    store.payments = [...(store.payments || []), outcomeData.paymentRow];
    await writeLocalStore(store);

    const allPayments = store.payments
      .filter((p) => p.booking_id === found.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      ok: true,
      booking: { ...stripSensitiveBookingFields(found), payments: allPayments },
      payment: outcomeData.paymentRow,
      descriptor: outcomeData.descriptor,
    };
  });
}
