"use client";
import { Trash2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { CART_VENDORS, money, partTotal } from "@/lib/finance";
import { DEFAULT_SECTIONS, PRICE_STATUSES, PURCHASING_STATUSES, emptyPart, type Part, type PartInput } from "@/lib/types";
import { useData } from "./DataProvider";
import { Button, Field, Modal } from "./ui";

const today = () => new Date().toISOString().slice(0, 10);

/** Datalists shared by forms so vendor/subsystem names stay consistent. */
export function useSuggestions() {
  const { parts } = useData();
  return useMemo(
    () => ({
      vendors: [...new Set([...CART_VENDORS, ...parts.map((p) => p.vendor).filter(Boolean)])].sort(),
      subsystems: [...new Set(parts.map((p) => p.subsystem).filter(Boolean))].sort(),
      sections: [...new Set([...DEFAULT_SECTIONS, ...parts.map((p) => p.section).filter(Boolean)])],
    }),
    [parts],
  );
}

export function SuggestionLists() {
  const { vendors, subsystems, sections } = useSuggestions();
  return (
    <>
      <datalist id="vendor-list">{vendors.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="section-list">{sections.map((v) => <option key={v} value={v} />)}</datalist>
      <datalist id="subsystem-list">{subsystems.map((v) => <option key={v} value={v} />)}</datalist>
    </>
  );
}

export function validatePart(p: PartInput): string | null {
  if (!p.section.trim()) return "Section is required";
  if (!p.name.trim()) return "Part name is required";
  if (!Number.isFinite(p.quantity) || p.quantity < 0) return "Quantity must be 0 or more";
  if (!Number.isFinite(p.unit_price) || p.unit_price < 0) return "Unit price must be 0 or more";
  if (p.product_url && !/^https?:\/\/\S+$/i.test(p.product_url)) return "Product URL must start with http:// or https://";
  return null;
}

export function PartForm({ part, section, onClose }: { part?: Part; section?: string; onClose: () => void }) {
  const { savePart, isStaff, payments, addPayment, deletePayment } = useData();
  const [form, setForm] = useState<PartInput>(() => {
    if (!part) return emptyPart(section);
    // image_url stays out: sending the old photo back would stop a changed product link from getting a new one.
    const { id: _i, created_at: _c, updated_at: _u, request_id: _r, image_url: _p, ...rest } = part;
    void [_i, _c, _u, _r, _p];
    return rest;
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof PartInput>(k: K, v: PartInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const readOnly = !isStaff;

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = { ...form, section: form.section.trim(), name: form.name.trim(), product_url: form.product_url.trim() };
    const err = validatePart(clean);
    if (err) return setError(err);
    // Moving to Ordered/Arrived stamps today's date if none was entered.
    if (clean.purchasing_status === "Ordered" && !clean.date_ordered) clean.date_ordered = today();
    if (clean.purchasing_status === "Arrived" && !clean.date_arrived) clean.date_arrived = today();
    setBusy(true);
    const ok = await savePart(clean, part?.id);
    setBusy(false);
    if (ok) onClose();
  }

  const partPayments = part ? payments.filter((p) => p.part_id === part.id) : [];
  const paid = partPayments.reduce((s, p) => s + Number(p.amount), 0);
  const total = partTotal(form);

  return (
    <Modal title={part ? (readOnly ? part.name : `Edit ${part.name}`) : "Add part"} onClose={onClose} wide>
      <SuggestionLists />
      <form onSubmit={submit}>
        <fieldset disabled={readOnly} className="grid gap-3 sm:grid-cols-6">
          <Field label="Section *" className="sm:col-span-2">
            <input list="section-list" value={form.section} onChange={(e) => set("section", e.target.value)} required />
          </Field>
          <Field label="Part name *" className="sm:col-span-2">
            <input value={form.name} onChange={(e) => set("name", e.target.value)} required />
          </Field>
          <Field label="Subsystem" className="sm:col-span-2">
            <input list="subsystem-list" value={form.subsystem} onChange={(e) => set("subsystem", e.target.value)} />
          </Field>
          <Field label="Description" className="sm:col-span-6">
            <input value={form.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
          <Field label="Vendor" className="sm:col-span-2">
            <input list="vendor-list" value={form.vendor} onChange={(e) => set("vendor", e.target.value)} />
          </Field>
          <Field label="Product URL" className="sm:col-span-4">
            <input type="url" value={form.product_url} onChange={(e) => set("product_url", e.target.value)} placeholder="https://" />
          </Field>
          <Field label="Quantity">
            <input type="number" min={0} step="any" value={Number.isNaN(form.quantity) ? "" : form.quantity} onChange={(e) => set("quantity", e.target.valueAsNumber)} required />
          </Field>
          <Field label="Unit price ($)">
            <input type="number" min={0} step="0.01" value={Number.isNaN(form.unit_price) ? "" : form.unit_price} onChange={(e) => set("unit_price", e.target.valueAsNumber)} required />
          </Field>
          <Field label="Total">
            <div className="num py-1.5 font-semibold text-accent">{money(Number.isFinite(total) ? total : 0)}</div>
          </Field>
          <Field label="Price" className="sm:col-span-1">
            <select value={form.price_status} onChange={(e) => set("price_status", e.target.value as PartInput["price_status"])}>
              {PRICE_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Purchasing status" className="sm:col-span-2">
            <select value={form.purchasing_status} onChange={(e) => set("purchasing_status", e.target.value as PartInput["purchasing_status"])}>
              {PURCHASING_STATUSES.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Requested by" className="sm:col-span-2">
            <input value={form.requested_by} onChange={(e) => set("requested_by", e.target.value)} />
          </Field>
          <Field label="Approved by" className="sm:col-span-2">
            <input value={form.approved_by} onChange={(e) => set("approved_by", e.target.value)} />
          </Field>
          <Field label="Date ordered">
            <input type="date" value={form.date_ordered ?? ""} onChange={(e) => set("date_ordered", e.target.value || null)} />
          </Field>
          <Field label="Date arrived">
            <input type="date" value={form.date_arrived ?? ""} onChange={(e) => set("date_arrived", e.target.value || null)} />
          </Field>
          <Field label="Notes" className="sm:col-span-6">
            <textarea rows={2} value={form.notes} onChange={(e) => set("notes", e.target.value)} />
          </Field>
        </fieldset>
        {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" onClick={onClose}>
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {!readOnly && (
            <Button variant="primary" disabled={busy}>
              {busy ? "Saving…" : part ? "Save changes" : "Add part"}
            </Button>
          )}
        </div>
      </form>

      {part && isStaff && (
        <div className="mt-6 border-t border-line pt-4">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-[15px] font-semibold">Payments</h3>
            <span className="num text-sm text-muted">
              Paid <span className="text-paper">{money(paid)}</span> of {money(partTotal(part))} · Outstanding{" "}
              <span className="text-accent">{money(Math.max(0, partTotal(part) - paid))}</span>
            </span>
          </div>
          {partPayments.map((p) => (
            <div key={p.id} className="flex items-center gap-3 border-t border-line py-1.5 text-sm">
              <span className="num w-24">{money(Number(p.amount))}</span>
              <span className="text-muted">{p.payment_date}</span>
              <span className="truncate text-muted">{[p.payment_reference, p.notes].filter(Boolean).join(" · ")}</span>
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto"
                aria-label="Delete payment"
                onClick={() => confirm(`Delete payment of ${money(Number(p.amount))}?`) && deletePayment(p.id)}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          <PaymentAdder partId={part.id} suggested={Math.max(0, partTotal(part) - paid)} onAdd={addPayment} />
        </div>
      )}
    </Modal>
  );
}

export function PaymentAdder({
  partId,
  suggested = 0,
  onAdd,
  children,
}: {
  partId: string | null;
  suggested?: number;
  onAdd: ReturnType<typeof useData>["addPayment"];
  children?: React.ReactNode;
}) {
  const [amount, setAmount] = useState(suggested ? suggested.toFixed(2) : "");
  const [date, setDate] = useState(today());
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);

  async function add(e: FormEvent) {
    e.preventDefault();
    const n = Number(amount);
    if (!(n > 0)) return setErr("Amount must be greater than 0");
    setErr(null);
    if (await onAdd({ part_id: partId, amount: n, payment_date: date, payment_reference: ref.trim(), notes: notes.trim() })) {
      setAmount("");
      setRef("");
      setNotes("");
    }
  }

  return (
    <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-2">
      {children}
      <Field label="Amount ($)">
        <input type="number" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-28" required />
      </Field>
      <Field label="Date">
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </Field>
      <Field label="Reference">
        <input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Order # / receipt" className="w-36" />
      </Field>
      <Field label="Notes" className="min-w-32 flex-1">
        <input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <Button variant="primary">Record payment</Button>
      {err && <p className="w-full text-sm text-red-400">{err}</p>}
    </form>
  );
}
