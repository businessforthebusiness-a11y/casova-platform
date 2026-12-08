import { createHash } from 'node:crypto';

export interface InvoiceRecordInput {
  publicReference: string;
  productType: string;
  supplier: string;
  supplierReference: string | null;
  bookingStatus: string;
  paymentStatus: string;
  currency: string;
  totalMinor: bigint;
  createdAt: Date;
  updatedAt: Date;
  customerEmail: string | null;
  customerName: string | null;
  travellers: unknown;
  itinerary: Record<string, unknown>;
  paymentAttempt?: {
    provider: string;
    providerPaymentId: string | null;
    capturedAt: Date | null;
    authorizedAt: Date | null;
  } | null;
}

export interface CasovaInvoicePayload {
  invoiceNumber: string;
  bookingReference: string;
  pnr: string | null;
  issuedAt: string;
  status: 'PAID' | 'AUTHORIZED_HOLD' | 'PENDING' | 'REFUNDED';
  currency: string;
  totalMinor: string;
  formattedTotal: string;
  customer: {
    name: string;
    email: string;
  };
  payment: {
    method: string;
    transactionReference: string | null;
    paidAt: string | null;
  };
  lineItems: Array<{
    description: string;
    quantity: number;
    amountMinor: string;
    formattedAmount: string;
  }>;
  verificationHash: string;
}

export function buildBookingInvoicePayload(
  input: InvoiceRecordInput,
): CasovaInvoicePayload {
  const invoiceNumber = `INV-${input.publicReference}`;
  const paidMinor = input.totalMinor.toString();
  const formattedTotal = formatMinorCurrency(input.totalMinor, input.currency);

  const travellersList = Array.isArray(input.travellers)
    ? (input.travellers as Array<{ givenName?: string; familyName?: string; email?: string }>)
    : [];
  const leadTraveller = travellersList[0];
  const customerName =
    input.customerName ||
    [leadTraveller?.givenName, leadTraveller?.familyName]
      .filter(Boolean)
      .join(' ') ||
    'Casova Traveler';
  const customerEmail = input.customerEmail || leadTraveller?.email || 'Not provided';

  const status: CasovaInvoicePayload['status'] =
    input.paymentStatus === 'CAPTURED'
      ? 'PAID'
      : input.paymentStatus === 'AUTHORIZED'
        ? 'AUTHORIZED_HOLD'
        : input.paymentStatus === 'REFUNDED' || input.paymentStatus === 'VOIDED'
          ? 'REFUNDED'
          : 'PENDING';

  const title =
    input.productType === 'FLIGHT'
      ? `Flight Reservation (${input.supplier}${input.supplierReference ? ` · PNR ${input.supplierReference}` : ''})`
      : `${typeof input.itinerary['propertyName'] === 'string' ? input.itinerary['propertyName'] : 'Accommodation Stay'} (${input.supplier})`;

  const verificationHash = createHash('sha256')
    .update(`${invoiceNumber}:${input.publicReference}:${paidMinor}:${input.currency}`)
    .digest('hex')
    .slice(0, 24);

  return {
    invoiceNumber,
    bookingReference: input.publicReference,
    pnr: input.supplierReference,
    issuedAt: input.updatedAt.toISOString(),
    status,
    currency: input.currency,
    totalMinor: paidMinor,
    formattedTotal,
    customer: {
      name: customerName,
      email: customerEmail,
    },
    payment: {
      method: 'Card (Visa / Mastercard via Stripe)',
      transactionReference: input.paymentAttempt?.providerPaymentId ?? null,
      paidAt:
        (input.paymentAttempt?.capturedAt ?? input.paymentAttempt?.authorizedAt)?.toISOString() ??
        null,
    },
    lineItems: [
      {
        description: `${title} — All-in confirmed package (taxes & supplier charges included)`,
        quantity: 1,
        amountMinor: paidMinor,
        formattedAmount: formattedTotal,
      },
    ],
    verificationHash,
  };
}

export function renderBookingInvoiceHtml(invoice: CasovaInvoicePayload): string {
  const esc = (raw: string): string =>
    raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rows = invoice.lineItems
    .map(
      (item) =>
        `<tr><td>${esc(item.description)}</td><td style="text-align:center;">${item.quantity}</td><td style="text-align:right;font-weight:700;">${esc(item.formattedAmount)}</td></tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${esc(invoice.invoiceNumber)} — Casova Receipt</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0F172A; max-width: 720px; margin: 32px auto; padding: 24px; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0E7C73; padding-bottom: 16px; }
    .badge { padding: 6px 12px; border-radius: 999px; background: #E6FFFA; color: #0F766E; font-weight: 700; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { padding: 12px; border-bottom: 1px solid #E2E8F0; text-align: left; }
    .tot { font-size: 20px; font-weight: 800; color: #0E7C73; text-align: right; margin-top: 20px; }
    .meta { margin-top: 18px; background: #F8FAFC; padding: 14px; border-radius: 10px; font-size: 13px; color: #475569; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div class="hdr">
    <div>
      <h1 style="margin:0;color:#0E7C73;">Casova Receipt &amp; Invoice</h1>
      <div style="color:#64748B;margin-top:4px;">${esc(invoice.invoiceNumber)} · Ref ${esc(invoice.bookingReference)}</div>
    </div>
    <span class="badge">${esc(invoice.status)}</span>
  </div>
  <div class="meta">
    <div><strong>Customer:</strong> ${esc(invoice.customer.name)} (${esc(invoice.customer.email)})</div>
    <div><strong>Supplier Conf / PNR:</strong> ${esc(invoice.pnr ?? 'Pending')}</div>
    <div><strong>Payment Method:</strong> ${esc(invoice.payment.method)}</div>
    <div><strong>Payment Txn:</strong> ${esc(invoice.payment.transactionReference ?? 'Authorized Hold')}</div>
    <div><strong>Issued At:</strong> ${esc(invoice.issuedAt)}</div>
  </div>
  <table>
    <thead><tr><th>Description</th><th style="text-align:center;">Qty</th><th style="text-align:right;">Amount</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
  <div class="tot">Total Paid: ${esc(invoice.formattedTotal)}</div>
  <p style="font-size:12px;color:#94A3B8;margin-top:28px;">Verification SHA-256: ${esc(invoice.verificationHash)}</p>
  <button onclick="window.print()" style="margin-top:12px;padding:10px 18px;background:#0E7C73;color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:700;">Print / Save PDF</button>
</body>
</html>`;
}

function formatMinorCurrency(amount: bigint, currency: string): string {
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const major = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${currency} ${major}.${frac}`;
}
