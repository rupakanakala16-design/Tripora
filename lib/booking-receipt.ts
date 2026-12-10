import {
  formatBookingStatusLabel,
  formatINR,
  formatPaymentMethodLabel,
  formatPaymentPlanLabel,
  formatPaymentStatusLabel,
  isBookingPartiallyPaid,
  type BookingRecord,
} from "./booking-types";

function escapeHtml(raw: string | number | null | undefined): string {
  return String(raw ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildBookingReceiptHtml(
  booking: BookingRecord,
  methodOverride?: string | null
): string {
  const latestPayment = booking.payments?.[0] || null;
  const methodLabel = formatPaymentMethodLabel(
    methodOverride || latestPayment?.payment_method || "upi_qr"
  );
  const amountPaid = Math.max(0, Math.round(Number(booking.amount_paid) || 0));
  const remainingBalance = Math.max(0, Math.round(Number(booking.remaining_balance) || 0));
  const txnRef = booking.gateway_order_id || latestPayment?.order_id || "DEMO-TXN";
  const simPayRef = booking.gateway_payment_id || latestPayment?.payment_id || "—";
  const paidTimestamp = booking.paid_at
    ? new Date(booking.paid_at).toLocaleString("en-IN")
    : new Date(booking.updated_at || booking.created_at).toLocaleString("en-IN");
  const isPartial = isBookingPartiallyPaid(booking.payment_status);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Tripora Demo Booking Receipt — ${escapeHtml(booking.booking_reference)}</title>
  <style>
    body { margin: 0; padding: 32px 16px; background: #0e0814; color: #f8eff8; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    .card { max-width: 720px; margin: 0 auto; background: #191022; border: 1px solid rgba(244,208,138,0.35); border-radius: 20px; padding: 32px; box-shadow: 0 24px 60px rgba(0,0,0,0.65); }
    .demo-banner { background: rgba(22,184,176,0.16); border: 1px solid rgba(22,184,176,0.45); color: #7eeae4; padding: 10px 14px; border-radius: 10px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; margin-bottom: 20px; }
    .brand { font-size: 22px; font-weight: 800; letter-spacing: 0.2em; color: #ffffff; }
    .sub { font-size: 12px; color: #ff9fc7; letter-spacing: 0.12em; text-transform: uppercase; margin-top: 4px; }
    h1 { font-size: 24px; margin: 18px 0 8px; color: #f4d08a; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 20px; padding-top: 20px; border-top: 1px solid rgba(255,255,255,0.12); }
    .field { background: rgba(0,0,0,0.32); border: 1px solid rgba(255,255,255,0.08); border-radius: 12px; padding: 12px 14px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.08em; color: #ff9fc7; display: block; margin-bottom: 4px; }
    .value { font-size: 14px; font-weight: 600; color: #ffffff; word-break: break-word; }
    .note { margin-top: 24px; font-size: 12px; color: #d8b9e8; line-height: 1.6; border-top: 1px solid rgba(255,255,255,0.12); padding-top: 16px; }
    @media print { body { background: #ffffff; color: #1a1025; } .card { background: #ffffff; color: #1a1025; border-color: #cccccc; box-shadow: none; } .field { background: #f9f6fb; border-color: #dddddd; } .label { color: #7a2956; } .value, h1, .brand { color: #1a1025; } .demo-banner { background: #e6f7f6; color: #055e5a; border-color: #16b8b0; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="demo-banner">
      DEMO MODE RECEIPT — SIMULATED TRANSACTION ONLY (NO REAL MONEY TRANSFERRED)
    </div>
    <div class="brand">TRIPORA</div>
    <div class="sub">${isPartial ? "Demo Advance Payment Receipt" : "Booking Confirmation &amp; Demo Receipt"}</div>
    <h1>${escapeHtml(booking.trip_title)}</h1>

    <div class="grid">
      <div class="field">
        <span class="label">Booking Reference</span>
        <span class="value">${escapeHtml(booking.booking_reference)}</span>
      </div>
      <div class="field">
        <span class="label">Destination</span>
        <span class="value">${escapeHtml(booking.destination_name)}</span>
      </div>
      <div class="field">
        <span class="label">Travel Dates</span>
        <span class="value">${escapeHtml(booking.departure_date)}${booking.return_date ? ` → ${escapeHtml(booking.return_date)}` : ""}</span>
      </div>
      <div class="field">
        <span class="label">Primary Traveller &amp; Party</span>
        <span class="value">${escapeHtml(booking.primary_contact.fullName)} (${escapeHtml(booking.traveller_count)} ${booking.traveller_count === 1 ? "Traveller" : "Travellers"})</span>
      </div>
      <div class="field">
        <span class="label">Payment Plan</span>
        <span class="value">${escapeHtml(formatPaymentPlanLabel(booking.payment_plan, booking.advance_percent))}</span>
      </div>
      <div class="field">
        <span class="label">Total Booking Amount</span>
        <span class="value">${escapeHtml(formatINR(booking.total_amount))}</span>
      </div>
      <div class="field">
        <span class="label">Simulated Amount Paid (Demo)</span>
        <span class="value">${escapeHtml(formatINR(amountPaid))}</span>
      </div>
      <div class="field">
        <span class="label">Remaining Balance</span>
        <span class="value">${escapeHtml(formatINR(remainingBalance))}</span>
      </div>
      <div class="field">
        <span class="label">Payment Method (Simulated)</span>
        <span class="value">${escapeHtml(methodLabel)}</span>
      </div>
      <div class="field">
        <span class="label">Transaction Reference</span>
        <span class="value">${escapeHtml(txnRef)}</span>
      </div>
      <div class="field">
        <span class="label">Simulated Payment ID</span>
        <span class="value">${escapeHtml(simPayRef)}</span>
      </div>
      <div class="field">
        <span class="label">Booking &amp; Payment Status</span>
        <span class="value">${escapeHtml(formatBookingStatusLabel(booking.booking_status))} / ${escapeHtml(formatPaymentStatusLabel(booking.payment_status))}</span>
      </div>
      <div class="field" style="grid-column: 1 / -1;">
        <span class="label">Recorded Timestamp</span>
        <span class="value">${escapeHtml(paidTimestamp)}</span>
      </div>
    </div>

    <p class="note">
      This document confirms a student demonstration reservation generated in Tripora Demo Gateway Mode. No actual UPI debit, card charge, or bank settlement took place. Keep your booking reference <strong>${escapeHtml(booking.booking_reference)}</strong> to inspect your booking in My Bookings.
    </p>
  </div>
</body>
</html>`;
}

export function downloadBookingReceipt(
  booking: BookingRecord,
  methodOverride?: string | null
): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const html = buildBookingReceiptHtml(booking, methodOverride);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Tripora-Demo-Receipt-${booking.booking_reference}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
