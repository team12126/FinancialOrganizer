"use client";
import { Check, ClipboardList, Download, ExternalLink, Inbox, Plus, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useData, type RequestInput } from "@/components/DataProvider";
import { SuggestionLists } from "@/components/PartForm";
import { Button, Card, Empty, Field, Modal, PageHeader, RequestBadge, Td, Th, cx } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { money, partTotal } from "@/lib/finance";
import type { PurchaseRequest } from "@/lib/types";

const blank: RequestInput = { part_name: "", description: "", quantity: 1, estimated_price: 0, subsystem: "", preferred_vendor: "", product_url: "", justification: "" };

function RequestForm({ onClose }: { onClose: () => void }) {
  const { submitRequest } = useData();
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RequestInput>(k: K, v: RequestInput[K]) => setF((x) => ({ ...x, [k]: v }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = { ...f, part_name: f.part_name.trim(), justification: f.justification.trim(), product_url: f.product_url.trim() };
    if (!clean.part_name) return setErr("Part name is required");
    if (!clean.justification) return setErr("Explain why the part is needed");
    if (!(clean.quantity > 0)) return setErr("Quantity must be greater than 0");
    if (!(clean.estimated_price >= 0)) return setErr("Estimated price must be 0 or more");
    if (clean.product_url && !/^https?:\/\/\S+$/i.test(clean.product_url)) return setErr("Product URL must start with http:// or https://");
    setBusy(true);
    const ok = await submitRequest(clean);
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal title="Request a part" onClose={onClose}>
      <SuggestionLists />
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <Field label="Part name *" className="sm:col-span-2">
          <input value={f.part_name} onChange={(e) => set("part_name", e.target.value)} required />
        </Field>
        <Field label="Description" className="sm:col-span-2">
          <input value={f.description} onChange={(e) => set("description", e.target.value)} />
        </Field>
        <Field label="Subsystem">
          <input list="subsystem-list" value={f.subsystem} onChange={(e) => set("subsystem", e.target.value)} />
        </Field>
        <Field label="Preferred vendor">
          <input list="vendor-list" value={f.preferred_vendor} onChange={(e) => set("preferred_vendor", e.target.value)} />
        </Field>
        <Field label="Quantity *">
          <input type="number" min={1} step="any" value={Number.isNaN(f.quantity) ? "" : f.quantity} onChange={(e) => set("quantity", e.target.valueAsNumber)} required />
        </Field>
        <Field label="Estimated unit price ($)" hint={`Total ≈ ${money(partTotal({ quantity: f.quantity, unit_price: f.estimated_price }))}`}>
          <input type="number" min={0} step="0.01" value={Number.isNaN(f.estimated_price) ? "" : f.estimated_price} onChange={(e) => set("estimated_price", e.target.valueAsNumber)} />
        </Field>
        <Field label="Product URL" className="sm:col-span-2">
          <input type="url" value={f.product_url} onChange={(e) => set("product_url", e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Why is it needed? *" className="sm:col-span-2">
          <textarea rows={3} value={f.justification} onChange={(e) => set("justification", e.target.value)} required />
        </Field>
        {err && <p className="text-sm text-red-400 sm:col-span-2">{err}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy}>{busy ? "Submitting…" : "Submit request"}</Button>
        </div>
      </form>
    </Modal>
  );
}

function ReviewBox({ r }: { r: PurchaseRequest }) {
  const { reviewRequest } = useData();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const decide = async (d: "approved" | "rejected") => {
    setBusy(true);
    await reviewRequest(r.id, d, notes.trim());
    setBusy(false);
  };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <input className="min-w-48 flex-1" placeholder="Review notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Review notes" />
      <Button variant="primary" disabled={busy} onClick={() => decide("approved")}>
        <Check className="size-4" /> Approve & add to BOM
      </Button>
      <Button variant="danger" disabled={busy} onClick={() => decide("rejected")}>
        <X className="size-4" /> Reject
      </Button>
    </div>
  );
}

export default function RequestsPage() {
  const { requests, history, profiles, isStaff, me } = useData();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"pending" | "all">(isStaff ? "pending" : "all");
  const name = (id: string | null) => profiles.find((p) => p.id === id)?.name || "—";
  const shown = tab === "pending" ? requests.filter((r) => r.status === "pending") : requests;

  const exportRequests = () =>
    downloadCsv("crabbots-purchase-requests.csv", [
      ["Submitted", "Requester", "Part Name", "Description", "Quantity", "Estimated Unit Price", "Estimated Total", "Subsystem", "Preferred Vendor", "Product URL", "Justification", "Status", "Reviewer", "Review Notes", "Reviewed"],
      ...requests.map((r) => [
        r.created_at, name(r.requester_id), r.part_name, r.description, r.quantity, r.estimated_price,
        partTotal({ quantity: r.quantity, unit_price: r.estimated_price }).toFixed(2), r.subsystem, r.preferred_vendor, r.product_url,
        r.justification, r.status, name(r.reviewer_id), r.review_notes, r.reviewed_at ?? "",
      ]),
    ]);

  return (
    <>
      <PageHeader
        title="Purchase Requests"
        subtitle={isStaff ? "Review student requests. Approved requests go straight into the BOM as Approved." : "Ask for a part. A captain or mentor will review it."}
        actions={
          <>
            <Button onClick={exportRequests}>
              <Download className="size-4" /> Export
            </Button>
            <Button variant="primary" onClick={() => setOpen(true)}>
              <Plus className="size-4" /> New request
            </Button>
          </>
        }
      />

      {isStaff && (
        <div className="mb-4 inline-flex rounded-lg border border-line bg-panel p-0.5 text-sm">
          {(["pending", "all"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cx("rounded-md px-3 py-1 capitalize", tab === t ? "bg-panel2 text-white" : "text-muted")}>
              {t} {t === "pending" && `(${requests.filter((r) => r.status === "pending").length})`}
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 ? (
        <Empty
          icon={tab === "pending" ? <Inbox className="size-5" /> : <ClipboardList className="size-5" />}
          title={tab === "pending" ? "You're all caught up" : "No requests yet"}
          action={
            <Button variant="primary" onClick={() => setOpen(true)}>
              <Plus className="size-4" /> New request
            </Button>
          }
        >
          {tab === "pending" ? "No requests are waiting for review." : "Need a part that isn't in the BOM? Request it and a captain or mentor will review it."}
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {shown.map((r) => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{r.part_name}</h3>
                    <RequestBadge status={r.status} />
                    {r.product_url && (
                      <a href={r.product_url} target="_blank" rel="noopener noreferrer" className="text-muted hover:text-accent" aria-label="Product page">
                        <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {r.requester_id === me?.id ? "You" : name(r.requester_id)} · {new Date(r.created_at).toLocaleString()}
                    {r.subsystem && ` · ${r.subsystem}`}
                    {r.preferred_vendor && ` · ${r.preferred_vendor}`}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <div className="num font-semibold text-accent">~{money(partTotal({ quantity: r.quantity, unit_price: r.estimated_price }))}</div>
                  <div className="num text-xs text-muted">
                    {r.quantity} × ~{money(Number(r.estimated_price))}
                  </div>
                </div>
              </div>
              {r.description && <p className="mt-2 text-sm text-zinc-300">{r.description}</p>}
              <p className="mt-2 text-sm">
                <span className="text-muted">Why: </span>
                {r.justification}
              </p>
              {r.status !== "pending" && (
                <p className="mt-2 text-xs text-muted">
                  {r.status === "approved" ? "Approved" : "Rejected"} by {name(r.reviewer_id)}
                  {r.reviewed_at && ` on ${new Date(r.reviewed_at).toLocaleString()}`}
                  {r.review_notes && <> · &ldquo;{r.review_notes}&rdquo;</>}
                </p>
              )}
              {isStaff && r.status === "pending" && <ReviewBox r={r} />}
            </Card>
          ))}
        </div>
      )}

      {isStaff && history.length > 0 && (
        <Card className="mt-8 overflow-hidden">
          <h2 className="px-5 py-4 text-[15px] font-semibold">Approval history</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <Th>When</Th>
                  <Th>Part</Th>
                  <Th>Requester</Th>
                  <Th>Decision</Th>
                  <Th>By</Th>
                  <Th>Notes</Th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => {
                  const r = requests.find((x) => x.id === h.request_id);
                  return (
                    <tr key={h.id}>
                      <Td className="whitespace-nowrap text-muted">{new Date(h.created_at).toLocaleString()}</Td>
                      <Td>{r?.part_name ?? "—"}</Td>
                      <Td>{name(r?.requester_id ?? null)}</Td>
                      <Td><RequestBadge status={h.decision} /></Td>
                      <Td>{name(h.approver_id)}</Td>
                      <Td className="text-muted">{h.notes}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {open && <RequestForm onClose={() => setOpen(false)} />}
    </>
  );
}
