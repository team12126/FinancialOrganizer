"use client";
import { ArrowDown, ArrowUp, ArrowUpDown, BadgeCheck, CircleDashed, Download, ExternalLink, FileUp, ListTree, Package, Pencil, Plus, Search, SearchX, Trash2, X } from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { CsvImport } from "@/components/CsvImport";
import { useData } from "@/components/DataProvider";
import { PartForm } from "@/components/PartForm";
import { Button, Card, Empty, Modal, Money, PageHeader, Price, StatusBadge, StatusSelect, Td, Th, cx } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { canonicalVendor, money, paidByPart, partTotal, sumTotals } from "@/lib/finance";
import { bomExportRows } from "@/lib/importer";
import { DEFAULT_SECTIONS, PURCHASING_STATUSES, type Part, type PartInput } from "@/lib/types";

type SortKey = "name" | "quantity" | "unit_price" | "total" | "subsystem" | "vendor";
type GroupKey = "" | "subsystem" | "vendor" | "purchasing_status";

const sorters: Record<SortKey, (a: Part, b: Part) => number> = {
  name: (a, b) => a.name.localeCompare(b.name),
  subsystem: (a, b) => a.subsystem.localeCompare(b.subsystem),
  vendor: (a, b) => a.vendor.localeCompare(b.vendor),
  quantity: (a, b) => a.quantity - b.quantity,
  unit_price: (a, b) => a.unit_price - b.unit_price,
  total: (a, b) => partTotal(a) - partTotal(b),
};

const groupLabel: Record<Exclude<GroupKey, "">, (p: Part) => string> = {
  subsystem: (p) => p.subsystem || "No subsystem",
  vendor: (p) => canonicalVendor(p.vendor) || "No vendor",
  purchasing_status: (p) => p.purchasing_status,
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
      className="num w-20 py-1 text-right"
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const n = e.currentTarget.valueAsNumber;
        if (!Number.isFinite(n) || n < 0) e.currentTarget.value = String(value);
        else if (n !== value) onSave(n);
      }}
    />
  );
}

/** Product photo on a white tile (store photos are shot on white), or a box icon while there's none. */
function PartThumb({ src }: { src?: string }) {
  const [broken, setBroken] = useState(false);
  const show = src && src !== "none" && !broken;
  return (
    <div className={cx("grid size-11 shrink-0 place-items-center overflow-hidden rounded-md border border-line", show ? "bg-white" : "bg-panel2")}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- photos come from any store's CDN
        <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-full object-contain p-0.5" />
      ) : (
        <Package className="size-4 text-line-strong" aria-hidden />
      )}
    </div>
  );
}

export default function BomPage() {
  const { parts, payments, isStaff, isMentor, savePart, deletePart } = useData();
  const [q, setQ] = useState("");
  const [subsystem, setSubsystem] = useState("");
  const [vendor, setVendor] = useState("");
  const [status, setStatus] = useState("");
  const [priceFilter, setPriceFilter] = useState("");
  const [groupBy, setGroupBy] = useState<GroupKey>("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [editing, setEditing] = useState<Part | "new" | null>(null);
  const [details, setDetails] = useState(false);
  const [importing, setImporting] = useState(false);
  const [section, setSection] = useState(""); // "" = All
  // shortcut: a new empty section only lives in this page's state until a part is added to it; add a sections table if empty tabs must persist.
  const [newSections, setNewSections] = useState<string[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const sections = useMemo(() => [...new Set([...DEFAULT_SECTIONS, ...parts.map((p) => p.section).filter(Boolean), ...newSections])], [parts, newSections]);
  const tabParts = useMemo(() => (section ? parts.filter((p) => p.section === section) : parts), [parts, section]);
  const target = section || "Robot";

  const subsystems = useMemo(() => [...new Set(parts.map((p) => p.subsystem).filter(Boolean))].sort(), [parts]);
  const vendors = useMemo(() => [...new Set(parts.map((p) => canonicalVendor(p.vendor)).filter(Boolean))].sort(), [parts]);
  const paid = useMemo(() => paidByPart(payments), [payments]);

  // Staff browsers fill in missing product photos in the background, a few at a time, once per part.
  const looked = useRef(new Set<string>());
  useEffect(() => {
    if (!isStaff) return;
    const todo = parts.filter((p) => p.image_url === "" && !looked.current.has(p.id));
    todo.forEach((p) => looked.current.add(p.id));
    let i = 0;
    const worker = async () => {
      for (let p = todo[i++]; p; p = todo[i++]) {
        // With a link: read its photo. Without one: search the FRC stores by name and fill in the link too.
        const body = JSON.stringify(p.product_url ? { url: p.product_url } : { name: p.name, vendor: p.vendor });
        const res = await fetch("/api/part-image", { method: "POST", headers: { "content-type": "application/json" }, body }).catch(() => null);
        if (!res?.ok) continue; // stays '' and is tried again next visit
        const { image, url } = (await res.json()) as { image: string | null; url?: string | null };
        await savePart(url && !p.product_url ? { image_url: image ?? "none", product_url: url } : { image_url: image ?? "none" }, p.id);
      }
    };
    for (let w = 0; w < 3; w++) void worker();
  }, [parts, isStaff, savePart]);

  // "/" jumps to search, like most data tools.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|SELECT|TEXTAREA/.test(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return tabParts
      .filter(
        (p) =>
          (!term || p.name.toLowerCase().includes(term) || p.description.toLowerCase().includes(term)) &&
          (!subsystem || p.subsystem === subsystem) &&
          (!vendor || canonicalVendor(p.vendor) === vendor) &&
          (!status || p.purchasing_status === status) &&
          (!priceFilter || p.price_status === priceFilter),
      )
      .sort((a, b) => sort.dir * sorters[sort.key](a, b));
  }, [tabParts, q, subsystem, vendor, status, priceFilter, sort]);

  const groups = useMemo(() => {
    if (!groupBy) return [{ name: "", parts: rows }];
    const map = new Map<string, Part[]>();
    for (const p of rows) {
      const k = groupLabel[groupBy](p);
      map.set(k, [...(map.get(k) ?? []), p]);
    }
    const order = groupBy === "purchasing_status" ? (a: string, b: string) => PURCHASING_STATUSES.indexOf(a as never) - PURCHASING_STATUSES.indexOf(b as never) : (a: string, b: string) => a.localeCompare(b);
    return [...map.keys()].sort(order).map((name) => ({ name, parts: map.get(name)! }));
  }, [rows, groupBy]);

  const activeFilters = [q.trim(), subsystem, vendor, status, priceFilter].filter(Boolean).length;
  const filtered = rows.length !== tabParts.length;
  const subtotal = sumTotals(rows);
  const estimated = sumTotals(rows.filter((p) => p.price_status === "Estimated"));
  const colCount = 8 +(section ? 0 : 1) + (isStaff ? 1 : 0) + (details ? 5 : 0);

  const update = (p: Part, patch: Partial<PartInput>) => {
    if (patch.purchasing_status === "Ordered" && !p.date_ordered) patch.date_ordered = new Date().toISOString().slice(0, 10);
    if (patch.purchasing_status === "Arrived" && !p.date_arrived) patch.date_arrived = new Date().toISOString().slice(0, 10);
    savePart(patch, p.id);
  };

  const sortTh = (k: SortKey, children: React.ReactNode, className?: string) => (
    <Th className={className}>
      <button
        className={cx("inline-flex items-center gap-1 rounded transition-colors hover:text-paper", sort.key === k && "text-paper")}
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : 1 }))}
        aria-label={`Sort by ${children}`}
      >
        {children}
        {sort.key !== k ? <ArrowUpDown className="size-3 opacity-60" /> : sort.dir === 1 ? <ArrowUp className="size-3 text-accent" /> : <ArrowDown className="size-3 text-accent" />}
      </button>
    </Th>
  );

  const addSection = () => {
    const name = prompt("New section name (e.g. Outreach, Pit, Spare Parts)")?.trim();
    if (!name) return;
    if (!sections.includes(name)) setNewSections((s) => [...s, name]);
    setSection(name);
  };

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
        subtitle={
          <>
            {parts.length} parts · <span className="num text-paper">{money(sumTotals(parts))}</span> across all sections
          </>
        }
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

      <div role="tablist" aria-label="Sections" className="mb-4 flex items-center gap-1 overflow-x-auto border-b border-line">
        {["", ...sections].map((s) => (
          <button
            key={s || "all"}
            role="tab"
            aria-selected={section === s}
            onClick={() => setSection(s)}
            className={cx(
              "-mb-px flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors duration-150",
              section === s ? "border-accent font-medium text-paper" : "border-transparent text-muted hover:text-paper",
            )}
          >
            {s || "All"}
            <span className={cx("num rounded-full px-1.5 text-xs", section === s ? "bg-accent/15 text-accent" : "bg-panel2 text-muted")}>
              {s ? parts.filter((p) => p.section === s).length : parts.length}
            </span>
          </button>
        ))}
        {isStaff && (
          <Button variant="ghost" size="icon" onClick={addSection} aria-label="Add section" title="Add section" className="ml-1">
            <Plus className="size-4" />
          </Button>
        )}
      </div>

      <Card className="mb-4 flex flex-wrap items-center gap-2 p-3">
        <label className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
          <input
            ref={searchRef}
            className="w-full pr-9 pl-8"
            placeholder="Search parts and descriptions"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQ("")}
            aria-label="Search parts"
          />
          <kbd className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 rounded border border-line px-1.5 text-[11px] text-muted sm:block">/</kbd>
        </label>
        <select value={subsystem} onChange={(e) => setSubsystem(e.target.value)} aria-label="Filter by subsystem" className={cx(subsystem && "border-accent/60")}>
          <option value="">All subsystems</option>
          {subsystems.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={vendor} onChange={(e) => setVendor(e.target.value)} aria-label="Filter by vendor" className={cx(vendor && "border-accent/60")}>
          <option value="">All vendors</option>
          {vendors.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status" className={cx(status && "border-accent/60")}>
          <option value="">All statuses</option>
          {PURCHASING_STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={priceFilter} onChange={(e) => setPriceFilter(e.target.value)} aria-label="Filter by price verification" className={cx(priceFilter && "border-accent/60")}>
          <option value="">Verified & estimated</option>
          <option>Verified</option>
          <option>Estimated</option>
        </select>
        {activeFilters > 0 && (
          <Button variant="ghost" onClick={clear}>
            <X className="size-4" /> Clear {activeFilters}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-3">
          <select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupKey)} aria-label="Group rows">
            <option value="">No grouping</option>
            <option value="subsystem">Group by subsystem</option>
            <option value="vendor">Group by vendor</option>
            <option value="purchasing_status">Group by status</option>
          </select>
          <label className="flex items-center gap-2 text-sm whitespace-nowrap text-muted">
            <input type="checkbox" checked={details} onChange={(e) => setDetails(e.target.checked)} /> More columns
          </label>
        </div>
      </Card>

      {parts.length === 0 ? (
        <Empty
          icon={<ListTree className="size-5" />}
          title="No parts yet"
          action={
            isStaff && (
              <Button variant="primary" onClick={() => setImporting(true)}>
                <FileUp className="size-4" /> Import BOM from CSV
              </Button>
            )
          }
        >
          {isStaff ? "Import your Google Sheets BOM, or add parts one at a time with Add part." : "A captain or mentor will import the BOM soon. You can still request parts."}
        </Empty>
      ) : (
        <Card className="overflow-hidden">
          <div className="max-h-[70vh] overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  {sortTh("name", "Part")}
                  {!section && <Th>Section</Th>}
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
                  <Th>
                    <span className="sr-only">Actions</span>
                  </Th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.name || "all"}>
                    {g.name && (
                      <tr>
                        <td colSpan={colCount} className="border-t border-line bg-panel2/40 px-3 py-2">
                          <div className="flex items-center justify-between gap-3 text-xs">
                            <span className="font-medium text-paper">
                              {g.name} <span className="ml-1 font-normal text-muted">{g.parts.length}</span>
                            </span>
                            <span className="num text-muted">{money(sumTotals(g.parts))}</span>
                          </div>
                        </td>
                      </tr>
                    )}
                    {g.parts.map((p) => (
                      <tr key={p.id} className="transition-colors duration-100 hover:bg-panel2/40">
                        <Td className="max-w-80">
                          <div className="flex items-center gap-3">
                            <PartThumb key={p.image_url} src={p.image_url} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <button className="truncate rounded text-left font-medium underline-offset-4 hover:text-accent hover:underline" onClick={() => setEditing(p)}>
                                  {p.name}
                                </button>
                                {p.product_url && (
                                  <a href={p.product_url} target="_blank" rel="noopener noreferrer" className="shrink-0 rounded text-muted transition-colors hover:text-accent" aria-label={`Product page for ${p.name}`}>
                                    <ExternalLink className="size-3.5" />
                                  </a>
                                )}
                              </div>
                              {p.description && <div className="mt-0.5 truncate text-xs text-muted">{p.description}</div>}
                            </div>
                          </div>
                        </Td>
                        {!section && <Td className="whitespace-nowrap text-muted">{p.section}</Td>}
                        <Td className="whitespace-nowrap text-muted">{p.subsystem || "—"}</Td>
                        <Td className="whitespace-nowrap text-muted">{p.vendor || "—"}</Td>
                        <Td className="text-right">
                          {isStaff ? (
                            <InlineNumber label={`Quantity of ${p.name}`} value={Number(p.quantity)} step="any" onSave={(n) => update(p, { quantity: n })} />
                          ) : (
                            <span className="num">{p.quantity}</span>
                          )}
                        </Td>
                        <Td className="text-right">
                          {isStaff ? (
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                title={`${p.price_status} price. Click to mark ${p.price_status === "Verified" ? "estimated" : "verified"}.`}
                                aria-label={`${p.price_status} price for ${p.name}; toggle`}
                                onClick={() => update(p, { price_status: p.price_status === "Verified" ? "Estimated" : "Verified" })}
                                className="rounded p-0.5 transition-colors hover:bg-panel2"
                              >
                                {p.price_status === "Verified" ? <BadgeCheck className="size-4 text-emerald-400" /> : <CircleDashed className="size-4 text-muted" />}
                              </button>
                              <InlineNumber label={`Unit price of ${p.name}`} value={Number(p.unit_price)} step="0.01" onSave={(n) => update(p, { unit_price: n })} />
                            </div>
                          ) : (
                            <Price value={Number(p.unit_price)} status={p.price_status} />
                          )}
                        </Td>
                        <Td className="text-right font-semibold whitespace-nowrap">
                          <Price value={partTotal(p)} status={p.price_status} />
                        </Td>
                        <Td>
                          {isStaff ? (
                            <StatusSelect
                              value={p.purchasing_status}
                              onChange={(e) => update(p, { purchasing_status: e.target.value as Part["purchasing_status"] })}
                              aria-label={`Status of ${p.name}`}
                            />
                          ) : (
                            <StatusBadge status={p.purchasing_status} />
                          )}
                        </Td>
                        {isStaff && (
                          <Td className="text-right">
                            <Money value={(paid.get(p.id) ?? 0) / 100} className={(paid.get(p.id) ?? 0) > 0 ? "text-zinc-300" : "text-muted"} />
                          </Td>
                        )}
                        {details && (
                          <>
                            <Td className="text-muted">{p.requested_by}</Td>
                            <Td className="text-muted">{p.approved_by}</Td>
                            <Td className="num whitespace-nowrap text-muted">{p.date_ordered}</Td>
                            <Td className="num whitespace-nowrap text-muted">{p.date_arrived}</Td>
                            <Td className="max-w-60 truncate text-muted">{p.notes}</Td>
                          </>
                        )}
                        <Td>
                          <div className="flex justify-end gap-0.5">
                            <Button variant="ghost" size="icon" onClick={() => setEditing(p)} aria-label={`Edit ${p.name}`} title="Edit">
                              <Pencil className="size-4" />
                            </Button>
                            {isMentor && (
                              <Button
                                variant="ghost"
                                size="icon"
                                aria-label={`Delete ${p.name}`}
                                title="Delete"
                                className="hover:text-red-400"
                                onClick={() => confirm(`Delete "${p.name}"? Recorded payments are kept as general expenses.`) && deletePart(p.id)}
                              >
                                <Trash2 className="size-4" />
                              </Button>
                            )}
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </Fragment>
                ))}
                {!rows.length && (
                  <tr>
                    <td colSpan={colCount} className="border-t border-line px-3 py-12 text-center text-muted">
                      <div className="flex flex-col items-center gap-2">
                        <SearchX className="size-5" />
                        {activeFilters ? "No parts match these filters." : `Nothing in ${section} yet.`}
                        {activeFilters > 0 ? (
                          <Button variant="ghost" onClick={clear}>
                            Clear filters
                          </Button>
                        ) : (
                          isStaff && (
                            <Button variant="ghost" onClick={() => setEditing("new")}>
                              <Plus className="size-4" /> Add a part to {target}
                            </Button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-panel2/60 px-4 py-3 text-sm">
            <span className="text-muted">
              {filtered ? `${rows.length} of ${tabParts.length} parts` : `${rows.length} parts`}
              {estimated > 0 && <> · <span className="num">~{money(estimated)}</span> estimated</>}
            </span>
            <span className="flex items-baseline gap-3">
              <span className="text-muted">{filtered ? "Filtered subtotal" : section ? `${section} total` : "BOM total"}</span>
              <span className="num text-lg font-semibold text-accent">{money(subtotal)}</span>
            </span>
          </div>
        </Card>
      )}

      {importing && (
        <Modal title={`Import CSV into ${target}`} onClose={() => setImporting(false)} wide>
          <CsvImport section={target} />
        </Modal>
      )}
      {editing && <PartForm part={editing === "new" ? undefined : editing} section={target} onClose={() => setEditing(null)} />}
    </>
  );
}
