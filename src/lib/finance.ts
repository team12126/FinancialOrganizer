/**
 * Single source of truth for every financial number in the app.
 * All sums are done in integer cents to avoid floating-point drift.
 *
 * How each purchasing status affects the budget:
 *   Need            -> counted in BOM total and Order total; not committed.
 *   Approved        -> committed (unpaid portion) until payments cover it.
 *   Ordered         -> committed (unpaid portion); payments recorded against it are "spent".
 *   Arrived         -> historical; only recorded payments count. Unpaid balance is flagged, not committed.
 *   Covered by KOP  -> no team purchase: counted in BOM total only, never in order/committed/spent.
 * Money spent = sum of recorded payments (never derived from status), so nothing is double-counted.
 */
import type { BudgetSettings, Part, Payment, PurchasingStatus } from "./types";

const cents = (n: number) => Math.round((Number(n) || 0) * 100);
const dollars = (c: number) => c / 100;

export const partTotal = (p: Pick<Part, "quantity" | "unit_price">) =>
  dollars(cents((Number(p.quantity) || 0) * (Number(p.unit_price) || 0)));

export const availableBudget = (b: BudgetSettings | null, includeDues: boolean) =>
  b
    ? dollars(
        cents(b.base_budget) + cents(b.additional_funding) + cents(b.other_funding) + (includeDues ? cents(b.student_dues) : 0),
      )
    : 0;

export function paidByPart(payments: Payment[]) {
  const m = new Map<string, number>();
  for (const pay of payments) if (pay.part_id) m.set(pay.part_id, (m.get(pay.part_id) ?? 0) + cents(pay.amount));
  return m; // values in cents
}

export interface StatusBucket {
  count: number;
  total: number;
}

export interface FinanceSummary {
  bomTotal: number;
  verifiedTotal: number;
  verifiedCount: number;
  partCount: number;
  /** Share of BOM value (0-1) whose price is verified. */
  verifiedShare: number;
  kopTotal: number;
  /** Need + Approved + Ordered at full part totals. */
  orderTotal: number;
  /** Need-status parts (not yet committed). */
  needTotal: number;
  /** Unpaid portion of Approved + Ordered parts. */
  committed: number;
  /** All recorded payments (part-linked and general expenses). */
  spent: number;
  /** Payments not linked to any part. */
  generalSpent: number;
  /** Arrived parts whose payments don't cover their total (likely missing payment records). */
  arrivedUnpaid: number;
  arrivedUnpaidCount: number;
  byStatus: Record<PurchasingStatus, StatusBucket>;
  withDues: BudgetView;
  withoutDues: BudgetView;
}

export interface BudgetView {
  available: number;
  remaining: number;
  /** Remaining after also buying every Need part. */
  projectedRemaining: number;
}

export function computeFinance(parts: Part[], payments: Payment[], budget: BudgetSettings | null): FinanceSummary {
  const paid = paidByPart(payments);
  const byStatus = {
    Need: { count: 0, total: 0 },
    Approved: { count: 0, total: 0 },
    Ordered: { count: 0, total: 0 },
    Arrived: { count: 0, total: 0 },
    "Covered by KOP": { count: 0, total: 0 },
  } as Record<PurchasingStatus, StatusBucket>;

  let bom = 0, verified = 0, verifiedCount = 0, kop = 0, order = 0, need = 0, committed = 0, arrivedUnpaid = 0, arrivedUnpaidCount = 0;

  for (const p of parts) {
    const t = cents(partTotal(p));
    const owed = Math.max(0, t - (paid.get(p.id) ?? 0));
    bom += t;
    if (p.price_status === "Verified") {
      verified += t;
      verifiedCount++;
    }
    const bucket = byStatus[p.purchasing_status];
    if (bucket) {
      bucket.count++;
      bucket.total += t;
    }
    switch (p.purchasing_status) {
      case "Covered by KOP":
        kop += t;
        break;
      case "Need":
        need += t;
        order += t;
        break;
      case "Approved":
      case "Ordered":
        order += t;
        committed += owed;
        break;
      case "Arrived":
        if (owed > 0) {
          arrivedUnpaid += owed;
          arrivedUnpaidCount++;
        }
        break;
    }
  }
  for (const b of Object.values(byStatus)) b.total = dollars(b.total);

  const spent = payments.reduce((s, p) => s + cents(p.amount), 0);
  const generalSpent = payments.reduce((s, p) => s + (p.part_id ? 0 : cents(p.amount)), 0);

  const view = (includeDues: boolean): BudgetView => {
    const available = cents(availableBudget(budget, includeDues));
    const remaining = available - spent - committed;
    return { available: dollars(available), remaining: dollars(remaining), projectedRemaining: dollars(remaining - need) };
  };

  return {
    bomTotal: dollars(bom),
    verifiedTotal: dollars(verified),
    verifiedCount,
    partCount: parts.length,
    verifiedShare: bom > 0 ? verified / bom : parts.length ? verifiedCount / parts.length : 0,
    kopTotal: dollars(kop),
    orderTotal: dollars(order),
    needTotal: dollars(need),
    committed: dollars(committed),
    spent: dollars(spent),
    generalSpent: dollars(generalSpent),
    arrivedUnpaid: dollars(arrivedUnpaid),
    arrivedUnpaidCount,
    byStatus,
    withDues: view(true),
    withoutDues: view(false),
  };
}

export const sumTotals = (parts: Part[]) => dollars(parts.reduce((s, p) => s + cents(partTotal(p)), 0));

// ---------------------------------------------------------------- vendors & carts

export const CART_VENDORS = ["WCP", "AndyMark", "REV Robotics"] as const;

const VENDOR_ALIASES: Record<string, string> = {
  wcp: "WCP",
  westcoastproducts: "WCP",
  westcoast: "WCP",
  andymark: "AndyMark",
  am: "AndyMark",
  rev: "REV Robotics",
  revrobotics: "REV Robotics",
};

/** Maps spelling variants ("West Coast Products", "rev") to one canonical vendor name. */
export function canonicalVendor(v: string) {
  const trimmed = (v ?? "").trim();
  return VENDOR_ALIASES[trimmed.toLowerCase().replace(/[^a-z0-9]/g, "")] ?? trimmed;
}

export interface VendorCart {
  vendor: string;
  /** Need + Approved: still to be ordered. */
  items: Part[];
  subtotal: number;
  /** Ordered, awaiting arrival. */
  ordered: Part[];
  orderedTotal: number;
}

/** Groups purchasable parts by vendor. KOP and Arrived parts are excluded. */
export function buildCarts(parts: Part[]): VendorCart[] {
  const map = new Map<string, VendorCart>();
  for (const v of CART_VENDORS) map.set(v, { vendor: v, items: [], subtotal: 0, ordered: [], orderedTotal: 0 });
  for (const p of parts) {
    const s = p.purchasing_status;
    if (s !== "Need" && s !== "Approved" && s !== "Ordered") continue;
    const vendor = canonicalVendor(p.vendor) || "No vendor";
    if (!map.has(vendor)) map.set(vendor, { vendor, items: [], subtotal: 0, ordered: [], orderedTotal: 0 });
    const cart = map.get(vendor)!;
    (s === "Ordered" ? cart.ordered : cart.items).push(p);
  }
  for (const c of map.values()) {
    c.subtotal = sumTotals(c.items);
    c.orderedTotal = sumTotals(c.ordered);
  }
  return [...map.values()];
}

export const money = (n: number) =>
  (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
