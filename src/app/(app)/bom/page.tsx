"use client";
import { ArrowDown, ArrowUp, ArrowUpDown, Download, ExternalLink, FileUp, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { CsvImport } from "@/components/CsvImport";
import { useData } from "@/components/DataProvider";
import { PartForm } from "@/components/PartForm";
import { Button, Card, Empty, Modal, Money, PageHeader, Price, StatusBadge, Td, Th, cx } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { canonicalVendor, money, paidByPart, partTotal, sumTotals } from "@/lib/finance";
import { bomExportRows } from "@/lib/importer";
import { PURCHASING_STATUSES, type Part, type PartInput } from "@/lib/types";

type SortKey = "name" | "quantity" | "unit_price" | "total" | "subsystem" | "vendor";

const sorters: Record<SortKey, (a: Part, b: Part) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  subsystem: (a, b) => a.subsystem.localeCompare(b.subsystem),
  vendor: (a, b) => a.vendor.localeCompare(b.vendor),
  quantity: (a, b) => a.quantity - b.quantity,
  unit_price: (a, b) => a.unit_price - b.unit_price,
  total: (a, b) => partTotal(a) - partTotal(b),
};

/** Number cell that saves on blur/Enter; re-mounts (via key) when the stored value changes. */
function InlineNumber({ value, step, onSave, label }: { value: number; step: string; onSave: (n: number) => void; label: string }) {
  return (
    <input
      key={value}
      type="number"
      min={0}
      step={step}
      defaultValue={value}
      aria-label={label}
      className="num w-20 text-right"
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const n = e.currentTarget.valueAsNumber;
        if (!Number.isFinite(n) || n < 0) e.currentTarget.value = String(value);
        else if (n !== value) onSave(n);
      }}
    />
  );
}

export default function BomPage() {
  const { parts, payments, isStaff, isMentor, savePart, deletePart } = useData();
  const [q, setQ] = useState("");
  const [subsystem, setSubsystem] = useState("");
  const [vendor, setVendor] = useState("");
  const [status, setStatus] = useState("");
  const [priceFilter, setPriceFilter] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [editing, setEditing] = useState<Part | "new" | null>(null);
  const [details, setDetails] = useState(false);
  const [importing, setImporting] = useState(false);

  const subsystems = useMemo(() => [...new Set(parts.map((p) => p.subsystem).filter(Boolean))].sort(), [parts]);
  const vendors = useMemo(() => [...new Set(parts.map((p) => canonicalVendor(p.vendor)).filter(Boolean))].sort(), [parts]);
  const paid = useMemo(() => paidByPart(payments), [payments]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return parts
      .filter(
        (p) =>
          (!term || p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term)) &&
          (!subsystem || p.subsystem === subsystem) &&
          (!vendor || canonicalVendor(p.vendor) === vendor) &&
          (!status || p.purchasing_status === status) &&
          (!priceFilter || p.price_status === priceFilter),
      )
      .sort((a, b) => sort.dir * sorters[sort.key](a, b));
  }, [parts, q, subsystem, vendor, status, priceFilter, sort]);

  const filtered = rows.length !== parts.length;
  const subtotal = sumTotals(rows);
  const estimated = sumTotals(rows.filter((p) => p.price_status === "Estimated"));

  const update = (p: Part, patch: Partial<PartInput>) => {
    if (patch.purchasing_status === "Ordered" && !p.date_ordered) patch.date_ordered = new Date().toISOString().slice(0, 10);
    if (patch.purchasing_status === "Arrived" && !p.date_arrived) patch.date_arrived = new Date().toISOString().slice(0, 10);
    savePart(patch, p.id);
  };

  const sortTh = (k: SortKey, children: React.ReactNode, className?: string) => (
    <Th className={className}>
      <button
        className={cx("inline-flex items-center gap-1 uppercase hover:text-white", sort.key === k && "text-white")}
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}
      >
        {children}
        {sort.key !== k ? <ArrowUpDown className="size-3" /> : sort.dir === 1 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
      </button>
    </Th>
  );

  const clear = () => {
    setQ("");
    setSubsystem("");
    setVendor("");
    setStatus("");
    setPriceFilter("");
  };

  return (
    <>
      <PageHeader
        title="Bill of Materials"
        subtitle={`${parts.length} parts · ${money(sumTotals(parts))} total`}
        actions={
          <>
            <Button onClick={() => downloadCsv("crabbots-bom-full.csv", bomExportRows(parts))}>
              <Download className="size-4" /> Export all
            </Button>
            <Button onClick={() => downloadCsv("crabbots-bom-filtered.csv", bomExportRows(rows))} disabled={!filtered}>
              <Download className="size-4" /> Export filtered
            </Button>
            {isStaff && (
              <Button onClick={() => setImporting(true)}>
                <FileUp className="size-4" /> Import CSV
              </Button>
            )}
            {isStaff && (
              <Button variant="primary" onClick={() => setEditing("new")}>
                <Plus className="size-4" /> Add part
              </Button>
            )}
          </>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-2 p-3">
        <label className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
          <input className="w-full pl-8" placeholder="Search parts…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search parts" />
        </label>
        <select value={subsystem} onChange={(e) => setSubsystem(e.target.value)} aria-label="Filter by subsystem">
          <option value="">All subsystems</option>
          {subsystems.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label="Filter by vendor">
          <option value="">All vendors</option>
          {vendors.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All statuses</option>
          {PURCHASING_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={priceFilter} onChange={(e) => setPriceFilter(e.target.value)} aria-label="Filter by price verification">
          <option value="">Verified & estimated</option>
          <option>Verified</option>
          <option>Estimated</option>
        </select>
        {filtered && (
          <Button variant="ghost" onClick={clear}>
            Clear
          </Button>
        )}
        <label className="ml-auto flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} /> More columns
        </label>
      </Card>

      {parts.length === 0 ? (
        <Empty>
          {isStaff ? (
            <div className="flex flex-col items-center gap-3">
              No parts yet. Import your Google Sheets BOM or add parts one by one.
              <Button variant="primary" onClick={() => setImporting(true)}>
                <FileUp className="size-4" /> Import BOM from CSV
              </Button>
            </div>
          ) : (
            "No parts yet. Captains will import the BOM soon."
          )}
        </Empty>
      ) : (
        <Card className="overflow-hidden">
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {sortTh("name", "Part")}
                  {sortTh("subsystem", "Subsystem")}
                  {sortTh("vendor", "Vendor")}
                  {sortTh("quantity", "Qty", "text-right")}
                  {sortTh("unit_price", "Unit price", "text-right")}
                  {sortTh("total", "Total", "text-right")}
                  <Th>Status</Th>
                  {isStaff && <Th className="text-right">Paid</Th>}
                  {details && (
                    <>
                      <Th>Requested</Th>
                      <Th>Approved</Th>
                      <Th>Ordered</Th>
                      <Th>Arrived</Th>
                      <Th>Notes</Th>
                    </>
                  )}
                  <Th />
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-panel2/50">
                    <Td className="max-w-72">
                      <div className="flex items-center gap-1.5">
                        <button className="truncate text-left font-medium hover:text-accent" onClick={() => setEditing(p)}>
                          {p.name}
                        </button>
                        {p.product_url && (
                          <a href={p.product_url} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-accent" aria-label="Product page">
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                      </div>
                      {p.description && <div className="truncate text-xs text-muted">{p.description}</div>}
                    </Td>
                    <Td className="text-muted">{p.subsystem}</Td>
                    <Td className="text-muted">{p.vendor}</Td>
                    <Td className="text-right">
                      {isStaff ? (
                        <InlineNumber label={`Quantity of ${p.name}`} value={Number(p.quantity)} step="any" onSave={(n) => update(p, { quantity: n })} />
                      ) : (
                        <span className="num">{p.quantity}</span>
                      )}
                    </Td>
                    <Td className="text-right">
                      {isStaff ? (
                        <div className="flex items-center justify-end gap-1">
                          <button
                            title={`${p.price_status} — click to toggle`}
                            onClick={() => update(p, { price_status: p.price_status === "Verified" ? "Estimated" : "Verified" })}
                            className={cx("rounded px-1 text-[10px] font-semibold", p.price_status === "Verified" ? "text-emerald-400" : "text-muted")}
                          >
                            {p.price_status === "Verified" ? "VER" : "EST"}
                          </button>
                          <InlineNumber label={`Unit price of ${p.name}`} value={Number(p.unit_price)} step="0.01" onSave={(n) => update(p, { unit_price: n })} />
                        </div>
                      ) : (
                        <Price value={Number(p.unit_price)} status={p.price_status} />
                      )}
                    </Td>
                    <Td className="text-right font-medium">
                      <Price value={partTotal(p)} status={p.price_status} />
                    </Td>
                    <Td>
                      {isStaff ? (
                        <select
                          value={p.purchasing_status}
                          onChange={(e) => update(p, { purchasing_status: e.target.value as Part["purchasing_status"] })}
                          aria-label={`Status of ${p.name}`}
                          className="py-1 text-xs"
                        >
                          {PURCHASING_STATUSES.map((s) => <option key={s}>{s}</option>)}
                        </select>
                      ) : (
                        <StatusBadge status={p.purchasing_status} />
                      )}
                    </Td>
                    {isStaff && (
                      <Td className="text-right">
                        <Money value={(paid.get(p.id) ?? 0) / 100} className="text-muted" />
                      </Td>
                    )}
                    {details && (
                      <>
                        <Td className="text-muted">{p.requested_by}</Td>
                        <Td className="text-muted">{p.approved_by}</Td>
                        <Td className="whitespace-nowrap text-muted">{p.date_ordered}</Td>
                        <Td className="whitespace-nowrap text-muted">{p.date_arrived}</Td>
                        <Td className="max-w-60 truncate text-muted">{p.notes}</Td>
                      </>
                    )}
                    <Td>
                      <div className="flex justify-end">
                        <Button variant="ghost" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`}>
                          <Pencil className="size-4" />
                        </Button>
                        {isMentor && (
                          <Button
                            variant="ghost"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => confirm(`Delete "${p.name}"? Recorded payments are kept as general expenses.`) && deletePart(p.id)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
                {!rows.length && (
                  <tr>
                    <Td colSpan={20} className="py-8 text-center text-muted">No parts match these filters.</Td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-panel2 px-4 py-3 text-sm">
            <span className="text-muted">
              {filtered ? `${rows.length} of ${parts.length} parts shown` : `${rows.length} parts`}
              {estimated > 0 && ` · ${money(estimated)} estimated`}
            </span>
            <span>
              {filtered ? "Filtered subtotal" : "BOM total"} <span className="num ml-2 text-lg font-semibold text-accent">{money(subtotal)}</span>
            </span>
          </div>
        </Card>
      )}

      {importing && (
        <Modal title="Import BOM from CSV" onClose={() => setImporting(false)} wide>
          <CsvImport />
        </Modal>
      )}
      {editing && <PartForm part={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}
