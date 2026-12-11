"use client";
import { AlertTriangle, CheckCircle2, FileUp, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { parseCsv } from "@/lib/csv";
import { computeFinance, money, partTotal } from "@/lib/finance";
import { IMPORT_FIELDS, buildImport, guessHeaderRow, guessMapping, type Mapping } from "@/lib/importer";
import { useData } from "./DataProvider";
import { Button, Card, Field, Money, StatusBadge, Td, Th, cx } from "./ui";

/** Upload → map columns → validate/preview → confirm. Rows with errors are listed and never imported silently. */
export function CsvImport({ section = "Robot" }: { section?: string }) {
  const { parts, importParts } = useData();
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][] | null>(null);
  const [headerRow, setHeaderRow] = useState(0);
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [includeExisting, setIncludeExisting] = useState(false);
  const [recordPayments, setRecordPayments] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function onFile(file: File | undefined) {
    if (!file) return;
    const parsed = parseCsv(await file.text());
    const h = guessHeaderRow(parsed);
    setFileName(file.name);
    setRows(parsed);
    setHeaderRow(h);
    setMapping(guessMapping(parsed[h] ?? []));
    setDone(null);
  }

  const changeHeader = (h: number) => {
    setHeaderRow(h);
    if (rows) setMapping(guessMapping(rows[h] ?? []));
  };

  const result = useMemo(() => (rows && mapping ? buildImport(rows, headerRow, mapping, parts, section) : null), [rows, mapping, headerRow, parts, section]);

  if (!rows || !mapping || !result) {
    return (
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted hover:border-accent">
        <FileUp className="size-6 text-accent" />
        <span>
          <span className="text-white">Choose a CSV file</span> exported from Google Sheets (File → Download → .csv)
        </span>
        <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
        {done && <span className="text-emerald-300">{done}</span>}
      </label>
    );
  }

  const headers = rows[headerRow] ?? [];
  const invalid = result.rows.filter((r) => r.errors.length);
  const existing = result.rows.filter((r) => !r.errors.length && r.existingId);
  const toImport = result.rows.filter((r) => !r.errors.length && (includeExisting || !r.existingId));
  const withWarnings = result.rows.filter((r) => r.warnings.length);
  const preview = computeFinance(toImport.map((r, i) => ({ ...r.part, id: String(i) })), [], null);
  const sheetTotal = mapping.total_price >= 0 ? toImport.reduce((s, r) => s + (r.sheetTotal ?? 0), 0) : null;
  const shown = onlyIssues ? result.rows.filter((r) => r.errors.length || r.warnings.length || r.existingId) : result.rows;

  async function confirmImport() {
    const msg = [
      `Import ${toImport.length} parts from ${fileName}?`,
      invalid.length && `${invalid.length} row(s) with errors will NOT be imported.`,
      existing.length && (includeExisting ? `${existing.length} part(s) already in the BOM will be added again.` : `${existing.length} part(s) already in the BOM will be skipped.`),
      result!.blank && `${result!.blank} blank line(s) are ignored.`,
      "Existing parts are never overwritten.",
    ]
      .filter(Boolean)
      .join("\n");
    if (!confirm(msg)) return;
    setBusy(true);
    const n = await importParts(toImport.map((r) => r.part), recordPayments);
    setBusy(false);
    if (n !== null) {
      setRows(null);
      setDone(`Imported ${n} parts from ${fileName}.`);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="text-sm">
          <span className="font-medium">{fileName}</span> <span className="text-muted">· {rows.length} lines</span>
        </div>
        <div className="flex items-end gap-2">
          <Field label="Header row">
            <select value={headerRow} onChange={(e) => changeHeader(+e.target.value)} className="max-w-72">
              {rows.slice(0, 15).map((r, i) => (
                <option key={i} value={i}>
                  Row {i + 1}: {r.filter(Boolean).slice(0, 4).join(", ").slice(0, 50)}
                </option>
              ))}
            </select>
          </Field>
          <Button onClick={() => setRows(null)}>Choose another file</Button>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium">1. Map columns</h3>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {IMPORT_FIELDS.map((f) => (
            <Field key={f.key} label={`${f.label}${f.required ? " *" : ""}`}>
              <select
                value={mapping[f.key]}
                onChange={(e) => setMapping({ ...mapping, [f.key]: +e.target.value })}
                className={cx(f.required && mapping[f.key] < 0 && "border-red-500")}
              >
                <option value={-1}>— not mapped —</option>
                {headers.map((h, i) => (
                  <option key={i} value={i}>
                    {h || `Column ${i + 1}`}
                  </option>
                ))}
              </select>
            </Field>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Rows without a Section value go into <span className="text-white">{section}</span>. Total Price is only used to check the math against your sheet (and to fill in a missing quantity or unit price).</p>
      </div>

      <div>
        <h3 className="mb-2 text-sm font-medium">2. Check the results</h3>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-3 text-sm">
            <div className="text-muted">Will import</div>
            <div className="num text-xl font-semibold text-accent">{toImport.length} parts</div>
            <div className="text-xs text-muted">{result.blank} blank lines ignored</div>
          </Card>
          <Card className="p-3 text-sm">
            <div className="text-muted">Imported BOM total</div>
            <div className="num text-xl font-semibold">{money(preview.bomTotal)}</div>
            {sheetTotal !== null && (
              <div className={cx("text-xs", Math.abs(sheetTotal - preview.bomTotal) > 0.01 ? "text-amber-300" : "text-emerald-300")}>
                Sheet Total column: {money(sheetTotal)}
              </div>
            )}
          </Card>
          <Card className="p-3 text-sm">
            <div className="text-muted">Order total / KOP</div>
            <div className="num text-xl font-semibold">{money(preview.orderTotal)}</div>
            <div className="text-xs text-muted">{money(preview.kopTotal)} covered by KOP</div>
          </Card>
          <Card className="p-3 text-sm">
            <div className="text-muted">Issues</div>
            <div className="text-xl font-semibold">
              <span className={invalid.length ? "text-red-400" : ""}>{invalid.length} errors</span>
              <span className="text-muted"> · </span>
              <span className={withWarnings.length ? "text-amber-300" : ""}>{withWarnings.length} warnings</span>
            </div>
            <div className="text-xs text-muted">{existing.length} already in BOM</div>
          </Card>
        </div>
      </div>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-line px-3 py-2 text-sm">
          <span className="text-muted">Preview</span>
          <label className="flex items-center gap-2 text-muted">
            <input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Only rows with issues
          </label>
        </div>
        <div className="max-h-[50vh] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <Th>Row</Th>
                <Th>Part</Th>
                <Th>Subsystem</Th>
                <Th>Vendor</Th>
                <Th className="text-right">Qty</Th>
                <Th className="text-right">Unit</Th>
                <Th className="text-right">Total</Th>
                <Th>Status</Th>
                <Th>Issues</Th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.rowNumber} className={cx(r.errors.length > 0 && "bg-red-500/5")}>
                  <Td className="num text-muted">
                    <span className="inline-flex items-center gap-1">
                      {r.errors.length ? (
                        <XCircle className="size-3.5 text-red-400" aria-label="error" />
                      ) : r.warnings.length || r.existingId ? (
                        <AlertTriangle className="size-3.5 text-amber-300" aria-label="warning" />
                      ) : (
                        <CheckCircle2 className="size-3.5 text-emerald-400" aria-label="ok" />
                      )}
                      {r.rowNumber}
                    </span>
                  </Td>
                  <Td className="max-w-56 truncate">{r.part.name || <span className="text-red-400">(empty)</span>}</Td>
                  <Td className="text-muted">{r.part.subsystem}</Td>
                  <Td className="text-muted">{r.part.vendor}</Td>
                  <Td className="num text-right">{r.part.quantity}</Td>
                  <Td className="num text-right">{money(r.part.unit_price)}</Td>
                  <Td className="text-right">
                    <Money value={partTotal(r.part)} />
                  </Td>
                  <Td>
                    <StatusBadge status={r.part.purchasing_status} />
                  </Td>
                  <Td className="text-xs">
                    {r.errors.map((e) => <div key={e} className="text-red-400">{e}</div>)}
                    {r.warnings.map((w) => <div key={w} className="text-amber-300">{w}</div>)}
                    {r.existingId && <div className="text-amber-300">Already in BOM (same name, vendor, subsystem)</div>}
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div>
        <h3 className="mb-2 text-sm font-medium">3. Confirm</h3>
        <div className="flex flex-col gap-2 text-sm">
          {existing.length > 0 && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={includeExisting} onChange={(e) => setIncludeExisting(e.target.checked)} />
              Also import the {existing.length} part(s) that already exist as separate entries (default: skip them)
            </label>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={recordPayments} onChange={(e) => setRecordPayments(e.target.checked)} />
            <span>
              Record a payment equal to the part total for every Ordered or Arrived part.
              <span className="block text-xs text-muted">
                Turn on if the spreadsheet counted ordered and arrived parts as money spent. Otherwise they stay unpaid until a payment is recorded.
              </span>
            </span>
          </label>
          <div className="mt-2">
            <Button variant="primary" disabled={busy || !toImport.length || mapping.name < 0} onClick={confirmImport}>
              {busy ? "Importing…" : `Import ${toImport.length} parts`}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
