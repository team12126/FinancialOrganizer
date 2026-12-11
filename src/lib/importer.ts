/** Turns spreadsheet CSV rows into validated BOM parts. Pure functions: unit-tested in tests/importer.test.ts. */
import { canonicalVendor, partTotal } from "./finance";
import type { Part, PartInput, PriceStatus, PurchasingStatus } from "./types";
import { emptyPart } from "./types";

export type FieldKey = keyof PartInput | "total_price";

export const IMPORT_FIELDS: { key: FieldKey; label: string; required?: boolean; synonyms: string[] }[] = [
  { key: "section", label: "Section", synonyms: ["section", "tab", "sheet"] },
  { key: "name", label: "Part Name", required: true, synonyms: ["partname", "part", "item", "itemname", "name", "component", "componentname"] },
  { key: "description", label: "Description", synonyms: ["description", "desc", "details", "itemdescription"] },
  { key: "subsystem", label: "Subsystem", synonyms: ["subsystem", "system", "mechanism", "assembly", "category"] },
  { key: "vendor", label: "Vendor", synonyms: ["vendor", "supplier", "store", "source", "seller", "company"] },
  { key: "product_url", label: "Product URL", synonyms: ["producturl", "url", "link", "productlink", "website", "productpage"] },
  { key: "quantity", label: "Quantity", synonyms: ["quantity", "qty", "count", "qtyneeded", "quantityneeded", "num"] },
  { key: "unit_price", label: "Unit Price", synonyms: ["unitprice", "price", "unitcost", "cost", "priceeach", "costeach", "priceperunit", "each"] },
  { key: "total_price", label: "Total Price", synonyms: ["totalprice", "total", "totalcost", "extendedprice", "linetotal", "subtotal"] },
  { key: "price_status", label: "Price Verification", synonyms: ["priceverification", "pricestatus", "priceverified", "verified", "pricetype", "estimated", "estimate"] },
  { key: "purchasing_status", label: "Purchasing Status", synonyms: ["purchasingstatus", "status", "orderstatus", "purchasestatus", "state"] },
  { key: "requested_by", label: "Requested By", synonyms: ["requestedby", "requester", "requestor", "whorequested"] },
  { key: "approved_by", label: "Approved By", synonyms: ["approvedby", "approver"] },
  { key: "date_ordered", label: "Date Ordered", synonyms: ["dateordered", "orderdate", "orderedon", "ordereddate", "ordered"] },
  { key: "date_arrived", label: "Date Arrived", synonyms: ["datearrived", "arrivaldate", "arrivedon", "datereceived", "arrived", "received"] },
  { key: "notes", label: "Notes", synonyms: ["notes", "note", "comments", "comment", "remarks"] },
];

/** field key -> column index (-1 = not mapped) */
export type Mapping = Record<FieldKey, number>;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function guessMapping(headers: string[]): Mapping {
  const mapping = Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, -1])) as Mapping;
  const used = new Set<number>();
  const h = headers.map(norm);
  // Exact matches first, so "Total Price" isn't grabbed by "price" before total_price sees it.
  for (const exact of [true, false]) {
    for (const f of IMPORT_FIELDS) {
      if (mapping[f.key] !== -1) continue;
      for (const syn of f.synonyms) {
        const i = h.findIndex((x, idx) => !used.has(idx) && x && (exact ? x === syn : syn.length >= 4 && x.includes(syn)));
        if (i !== -1) {
          mapping[f.key] = i;
          used.add(i);
          break;
        }
      }
    }
  }
  return mapping;
}

/** Index of the first row that looks like a header (at least 2 recognizable column names). */
export function guessHeaderRow(rows: string[][]) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const m = guessMapping(rows[i]);
    if (Object.values(m).filter((v) => v !== -1).length >= 2 && m.name !== -1) return i;
  }
  return 0;
}

export function parseMoney(raw: string): { value: number | null; error?: string } {
  let s = (raw ?? "").trim();
  if (!s || s === "-") return { value: null };
  const negative = /^\(.*\)$/.test(s) || s.startsWith("-");
  s = s.replace(/[()$€£,\s]|USD/gi, "").replace(/^-/, "");
  const n = Number(s);
  if (!s || !Number.isFinite(n)) return { value: null, error: `"${raw}" is not a number` };
  if (negative) return { value: null, error: `Negative amount "${raw}"` };
  return { value: n };
}

export function parseDate(raw: string): string | null | undefined {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
  return undefined; // unrecognized
}
const iso = (y: number, mo: number, d: number) =>
  mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : undefined;

export function parseStatus(raw: string): PurchasingStatus | undefined {
  const s = norm(raw ?? "");
  if (!s) return "Need";
  if (s.includes("kop")) return "Covered by KOP";
  if (/arriv|receiv|deliver|inhand|have|done|complete/.test(s)) return "Arrived";
  if (/^(need|needed|notordered|toorder|needtoorder|needtobuy|tobuy|pending|no)/.test(s)) return "Need";
  if (s.includes("order") || s === "purchased" || s === "bought") return "Ordered";
  if (s.includes("approv")) return "Approved";
  return undefined;
}

export const parsePriceStatus = (raw: string): PriceStatus =>
  /^(verified|verif|yes|y|true|confirmed|actual|x|✓|✔)/.test((raw ?? "").trim().toLowerCase()) ? "Verified" : "Estimated";

export interface ImportRow {
  rowNumber: number; // 1-based line in the CSV file
  part: PartInput;
  sheetTotal: number | null;
  errors: string[];
  warnings: string[];
  duplicateInFile?: boolean;
  existingId?: string;
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function normalizeRow(cells: string[], mapping: Mapping, rowNumber: number): ImportRow | null {
  if (cells.every((c) => !c.trim())) return null; // fully blank line
  const get = (k: FieldKey) => (mapping[k] >= 0 ? (cells[mapping[k]] ?? "").trim() : "");
  const errors: string[] = [];
  const warnings: string[] = [];
  const extraNotes: string[] = [];
  const part = emptyPart();

  part.section = get("section");
  part.name = get("name");
  if (!part.name) errors.push("Missing part name");
  part.description = get("description");
  part.subsystem = get("subsystem");
  part.vendor = canonicalVendor(get("vendor"));
  part.product_url = get("product_url");
  part.requested_by = get("requested_by");
  part.approved_by = get("approved_by");
  part.notes = get("notes");

  const price = parseMoney(get("unit_price"));
  const total = parseMoney(get("total_price"));
  const qtyRaw = get("quantity").replace(/,/g, "");
  if (price.error) errors.push(`Unit price: ${price.error}`);
  if (total.error) warnings.push(`Total price: ${total.error} (ignored)`);
  const sheetTotal = total.value;

  let qty = qtyRaw ? Number(qtyRaw) : NaN;
  if (qtyRaw && (!Number.isFinite(qty) || qty < 0)) {
    errors.push(`Quantity "${qtyRaw}" is not a valid number`);
    qty = 0;
  } else if (!qtyRaw) {
    qty = sheetTotal != null && price.value ? round(sheetTotal / price.value, 3) : 1;
    warnings.push(`Quantity missing; using ${qty}`);
  }
  part.quantity = qty;

  if (price.value != null) part.unit_price = price.value;
  else if (!price.error) {
    if (sheetTotal != null && qty > 0) {
      part.unit_price = round(sheetTotal / qty, 4);
      warnings.push("Unit price missing; derived from total price");
    } else warnings.push("Price missing; using $0.00");
  }

  if (sheetTotal != null && Math.abs(partTotal(part) - sheetTotal) > 0.01)
    warnings.push(`Sheet total ${sheetTotal.toFixed(2)} ≠ qty × price ${partTotal(part).toFixed(2)}`);

  part.price_status = parsePriceStatus(get("price_status"));

  const statusRaw = get("purchasing_status");
  const status = parseStatus(statusRaw);
  if (!status) {
    warnings.push(`Unknown status "${statusRaw}"; set to Need`);
    extraNotes.push(`Original status: ${statusRaw}`);
  }
  part.purchasing_status = status ?? "Need";

  for (const k of ["date_ordered", "date_arrived"] as const) {
    const raw = get(k);
    const d = parseDate(raw);
    if (d === undefined) {
      warnings.push(`Unrecognized date "${raw}" (kept in notes)`);
      extraNotes.push(`${k === "date_ordered" ? "Ordered" : "Arrived"}: ${raw}`);
    }
    part[k] = d ?? null;
  }
  if (extraNotes.length) part.notes = [part.notes, ...extraNotes].filter(Boolean).join(" | ");

  return { rowNumber, part, sheetTotal, errors, warnings };
}

const dupKey = (p: Pick<Part, "section" | "name" | "vendor" | "subsystem">) =>
  [p.section, p.name, p.vendor, p.subsystem].map((s) => (s ?? "").trim().toLowerCase()).join("|");

/** Builds import rows from parsed CSV, flagging duplicate names in the file and parts that already exist. */
/** Rows without a Section column value go into `section` (the tab being imported into). */
export function buildImport(rows: string[][], headerRow: number, mapping: Mapping, existing: Part[], section = "Robot") {
  const out: ImportRow[] = [];
  let blank = 0;
  for (let i = headerRow + 1; i < rows.length; i++) {
    const r = normalizeRow(rows[i], mapping, i + 1);
    if (r) {
      r.part.section ||= section;
      out.push(r);
    } else blank++;
  }
  const nameCount = new Map<string, number>();
  for (const r of out) {
    const k = r.part.name.toLowerCase();
    if (k) nameCount.set(k, (nameCount.get(k) ?? 0) + 1);
  }
  const existingByKey = new Map(existing.map((p) => [dupKey(p), p.id]));
  for (const r of out) {
    if ((nameCount.get(r.part.name.toLowerCase()) ?? 0) > 1) {
      r.duplicateInFile = true;
      r.warnings.push("Part name appears more than once in this file");
    }
    r.existingId = existingByKey.get(dupKey(r.part));
  }
  return { rows: out, blank };
}

// ---------------------------------------------------------------- export

export const BOM_EXPORT_HEADERS = IMPORT_FIELDS.map((f) => f.label);

export const bomExportRows = (parts: Part[]): unknown[][] => [
  BOM_EXPORT_HEADERS,
  ...parts.map((p) => IMPORT_FIELDS.map((f) => (f.key === "total_price" ? partTotal(p).toFixed(2) : (p[f.key] ?? "")))),
];
