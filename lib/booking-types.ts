import type { ItineraryDay, TripItinerary } from "./types";

export type BookingType = "fixed_package" | "custom_trip";

export type PackagePublishStatus =
  | "draft"
  | "published"
  | "unpublished"
  | "archived";

export type BookingStatus =
  | "pending"
  | "awaiting_confirmation"
  | "confirmed"
  | "rejected"
  | "cancelled";

export type PaymentPlan = "full" | "advance";

export type PaymentAttemptPlan = "full" | "advance" | "remaining_balance";

export type PaymentStatus =
  | "not_started"
  | "pending"
  | "partially_paid"
  | "paid"
  | "verified"
  | "failed"
  | "refunded";

export function isBookingFullyPaid(status: PaymentStatus): boolean {
  return status === "paid" || status === "verified";
}

export function isBookingPartiallyPaid(status: PaymentStatus): boolean {
  return status === "partially_paid";
}

export type CustomRequestStatus =
  | "submitted"
  | "under_review"
  | "draft"
  | "sent"
  | "quoted"
  | "accepted"
  | "change_requested"
  | "declined"
  | "expired"
  | "booked"
  | "cancelled";

export type QuotationStatus =
  | "draft"
  | "sent"
  | "pending_owner_approval"
  | "owner_approved"
  | "accepted"
  | "change_requested"
  | "declined"
  | "rejected"
  | "expired"
  | "withdrawn";

export interface QuotationAuditEvent {
  id: string;
  request_id: string;
  quotation_id?: string | null;
  actor_type: "customer" | "owner" | "system";
  event_type: string;
  summary: string;
  previous_status?: string | null;
  new_status?: string | null;
  created_at: string;
}

export interface OptionalAddon {
  id: string;
  name: string;
  description: string;
  price: number;
  pricingMode: "per_person" | "per_booking";
}

export interface PackageDeparture {
  id: string;
  package_id: string;
  departure_date: string; // YYYY-MM-DD
  return_date: string; // YYYY-MM-DD
  total_slots: number;
  booked_slots: number;
  is_available: boolean;
}

export interface TravelPackage {
  id: string;
  slug: string;
  destination_id: string;
  destination_name: string;
  destination_region: string;
  title: string;
  subtitle: string;
  summary: string;
  duration_days: number;
  duration_nights: number;
  price_per_person: number;
  currency: "INR";
  max_guests_per_booking: number;
  tax_rate_percent: number;
  group_discount_threshold: number;
  group_discount_percent: number;
  image_url: string;
  gallery_images: string[];
  accommodation_details: string;
  transportation_details: string;
  cancellation_policy: string;
  inclusions: string[];
  exclusions: string[];
  itinerary: ItineraryDay[];
  optional_addons: OptionalAddon[];
  departures: PackageDeparture[];
  publish_status: PackagePublishStatus;
  is_active: boolean;
}

export interface CostBreakdownItem {
  label: string;
  category: string;
  amount: number;
}

export interface TripQuotation {
  id: string;
  request_id: string;
  destination_id: string;
  version?: number;
  title: string;
  currency: "INR";
  travellers_count?: number;
  per_person_price?: number | null;
  tax_rate_percent?: number;
  cost_breakdown: CostBreakdownItem[];
  subtotal_amount: number;
  discount_amount: number;
  tax_amount: number;
  agreed_price: number;
  payment_terms?: string;
  proposed_itinerary?: ItineraryDay[];
  inclusions: string[];
  exclusions: string[];
  optional_addons: OptionalAddon[];
  owner_notes: string;
  customer_change_message?: string;
  valid_until: string;
  owner_approved: boolean;
  status: QuotationStatus;
  sent_at?: string | null;
  accepted_at?: string | null;
  declined_at?: string | null;
  created_at: string;
}

export interface CustomTripRequest {
  id: string;
  request_reference?: string;
  visitor_id: string;
  user_id?: string | null;
  trip_id?: string | null;
  destination_id: string;
  destination_name: string;
  destination_image: string;
  title: string;
  custom_destination?: string | null;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  travel_mood: string;
  preferred_start_date: string;
  preferred_end_date: string;
  days_count?: number;
  travelers_count: number;
  accommodation_preference?: string;
  transport_preference?: string;
  activities_summary?: string;
  estimated_budget?: number | null;
  itinerary: TripItinerary;
  special_notes: string;
  change_request_message?: string;
  status: CustomRequestStatus;
  owner_approved: boolean;
  is_demo_seed?: boolean;
  created_at: string;
  quotation?: TripQuotation | null;
  events?: QuotationAuditEvent[];
}

export interface PrimaryContact {
  fullName: string;
  email: string;
  phone: string;
}

export interface AdditionalTraveller {
  fullName: string;
}

export interface SelectedAddonSnapshot {
  id: string;
  name: string;
  pricingMode: "per_person" | "per_booking";
  unitPrice: number;
  totalPrice: number;
}

export interface PriceSnapshot {
  currency: "INR";
  pricingLabel: string;
  perPersonPrice: number | null;
  travellerCount: number;
  baseSubtotal: number;
  addonsTotal: number;
  discountAmount: number;
  discountReason?: string;
  taxRatePercent: number;
  taxAmount: number;
  finalAmount: number;
  costBreakdown?: CostBreakdownItem[];
}

export type PaymentAttemptStatus =
  | "created"
  | "pending"
  | "verified"
  | "failed"
  | "cancelled";

export type DemoPaymentMethodId =
  | "upi_gpay"
  | "upi_phonepe"
  | "upi_paytm"
  | "upi_other"
  | "upi_id"
  | "upi_qr"
  | "card_credit"
  | "card_debit"
  | "net_banking"
  | "wallet";

export type DemoPaymentOutcome = "success" | "failed" | "pending" | "user_dropped";

export type DemoSimulatorStatus = "SUCCESS" | "PENDING" | "USER_DROPPED" | "FAILED";

export interface PaymentTransactionRecord {
  id: string;
  booking_id: string;
  booking_reference: string;
  provider: string;
  payment_method?: string | null;
  is_demo?: boolean;
  payment_plan?: PaymentAttemptPlan;
  order_id: string;
  payment_id?: string | null;
  amount_paise: number;
  amount_inr: number;
  currency: "INR";
  status: PaymentAttemptStatus;
  payment_verified: boolean;
  failure_code?: string | null;
  failure_reason?: string | null;
  paid_at?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface BookingRecord {
  id: string;
  booking_reference: string;
  booking_type: BookingType;
  visitor_id: string;
  user_id?: string | null;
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
  total_amount: number;
  currency: "INR";
  booking_status: BookingStatus;
  payment_status: PaymentStatus;
  payment_plan?: PaymentPlan;
  advance_percent?: number;
  amount_payable_now?: number;
  amount_paid?: number;
  remaining_balance?: number;
  payment_provider?: string | null;
  gateway_order_id?: string | null;
  gateway_payment_id?: string | null;
  payment_verified?: boolean;
  paid_at?: string | null;
  payment_failure_reason?: string | null;
  payments?: PaymentTransactionRecord[];
  created_at: string;
  updated_at?: string;
}

export interface BookingEvent {
  id: string;
  booking_id: string;
  actor_type: "customer" | "owner" | "system";
  event_type: "created" | "confirmed" | "rejected" | "cancelled" | "note_added" | "payment_updated";
  summary: string;
  previous_status?: string | null;
  new_status?: string | null;
  created_at: string;
}

export interface OwnerBookingRecord extends BookingRecord {
  internal_notes: string;
  rejection_reason?: string | null;
  cancellation_reason?: string | null;
  confirmed_at?: string | null;
  cancelled_at?: string | null;
  itinerary: ItineraryDay[];
  history: BookingEvent[];
}

export interface OwnerDashboardMetrics {
  totalBookings: number;
  pendingBookings: number;
  confirmedBookings: number;
  rejectedBookings: number;
  cancelledBookings: number;
  customTripRequests: number;
  pendingCustomRequests: number;
  paymentsVerified: number;
  pendingPayments: number;
  realRevenueInr: number;
  demoTransactionsCount: number;
  demoVolumeInr: number;
  totalCustomers: number;
  totalPackages: number;
  activePackages: number;
  totalDestinations: number;
  activeDestinations: number;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(safe);
}

export function formatBookingStatusLabel(status: BookingStatus): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "awaiting_confirmation":
      return "Awaiting Confirmation";
    case "confirmed":
      return "Confirmed";
    case "rejected":
      return "Rejected";
    case "cancelled":
      return "Cancelled";
  }
}

export function formatPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case "not_started":
      return "Not Started";
    case "pending":
      return "Pending";
    case "partially_paid":
      return "Partially Paid";
    case "paid":
    case "verified":
      return "Paid";
    case "failed":
      return "Failed";
    case "refunded":
      return "Refunded";
  }
}

export function formatPaymentPlanLabel(
  plan?: PaymentPlan | PaymentAttemptPlan | null,
  advancePercent = 20
): string {
  switch (plan) {
    case "advance":
      return `Advance (${advancePercent}%)`;
    case "remaining_balance":
      return "Remaining Balance";
    case "full":
    default:
      return "Full Payment";
  }
}

export function formatPaymentMethodLabel(method?: string | null): string {
  switch (method) {
    case "upi_gpay":
      return "UPI • Google Pay";
    case "upi_phonepe":
      return "UPI • PhonePe";
    case "upi_paytm":
      return "UPI • Paytm";
    case "upi_other":
      return "UPI • Other UPI Apps";
    case "upi_id":
      return "UPI • UPI ID";
    case "upi_qr":
      return "UPI • QR Code";
    case "card_credit":
      return "Card • Credit Card";
    case "card_debit":
      return "Card • Debit Card";
    case "net_banking":
      return "Net Banking (Demo)";
    case "wallet":
      return "Wallet (Demo)";
    default:
      return method ? method.replace(/_/g, " ") : "Gateway Payment";
  }
}

export function formatCustomQuotationStatusLabel(status: string): string {
  switch (status) {
    case "submitted":
      return "Submitted";
    case "under_review":
      return "Under Review";
    case "draft":
      return "Draft";
    case "sent":
    case "quoted":
    case "owner_approved":
      return "Sent";
    case "accepted":
      return "Accepted";
    case "change_requested":
      return "Change Requested";
    case "declined":
    case "rejected":
      return "Declined";
    case "expired":
      return "Expired";
    case "withdrawn":
      return "Withdrawn";
    case "booked":
      return "Booked";
    default:
      return status.replace(/_/g, " ");
  }
}
