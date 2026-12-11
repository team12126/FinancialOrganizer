"use client";
import { AlertTriangle, Download, Lock, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useData } from "@/components/DataProvider";
import { PaymentAdder } from "@/components/PartForm";
import { Button, Card, Empty, Field, Money, PageHeader, StatusBadge, Td, Th, cx } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { money } from "@/lib/finance";
import type { BudgetSettings } from "@/lib/types";

const RULES = [
  ["Need", "Counted in BOM and Order totals. Not committed, not spent."],
  ["Approved", "Committed: its unpaid balance reduces money remaining."],
  ["Ordered", "Committed until paid. Recorded payments move the paid portion to Money spent."],
  ["Arrived", "Historical. Counts as spent only through recorded payments; unpaid balances are flagged below."],
  ["Covered by KOP", "No team purchase. In BOM total only; never reduces the budget."],
] as const;

function FundingForm() {
  const { budget, isMentor, saveBudget } = useData();
  const [f, setF] = useState<Omit<BudgetSettings, "updated_at">>(() => ({
    base_budget: Number(budget?.base_budget ?? 0),
    student_dues: Number(budget?.student_dues ?? 0),
    additional_funding: Number(budget?.additional_funding ?? 0),
    other_funding: Number(budget?.other_funding ?? 0),
    funding_notes: budget?.funding_notes ?? "",
  }));
  const [err, setErr] = useState<string | null>(null);
  const nums = ["base_budget", "student_dues", "additional_funding", "other_funding"] as const;
  const labels = { base_budget: "Base team budget", student_dues: "Student dues collected", additional_funding: "Additional funding", other_funding: "Other funding sources" };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (nums.some((k) => !Number.isFinite(f[k]) || f[k] < 0)) return setErr("Amounts must be 0 or more");
    setErr(null);
    await saveBudget(f);
  }

  return (
    <Card className="p-5">
      <h2 className="text-[15px] font-semibold">Funding</h2>
      <p className="mb-4 text-xs text-muted">{isMentor ? "Mentors can change these values." : "Only mentors can change funding."}</p>
      <form onSubmit={submit}>
        <fieldset disabled={!isMentor} className="grid gap-3 sm:grid-cols-2">
          {nums.map((k) => (
            <Field key={k} label={`${labels[k]} ($)`}>
              <input type="number" min={0} step="0.01" value={Number.isNaN(f[k]) ? "" : f[k]} onChange={(e) => setF((x) => ({ ...x, [k]: e.target.valueAsNumber }))} />
            </Field>
          ))}
          <Field label="Notes on funding sources" className="sm:col-span-2">
            <textarea rows={2} value={f.funding_notes} onChange={(e) => setF((x) => ({ ...x, funding_notes: e.target.value }))} placeholder="e.g. Sponsor grant $500, school district $2,000" />
          </Field>
        </fieldset>
        {err && <p className="mt-2 text-sm text-red-400">{err}</p>}
        {isMentor && (
          <Button variant="primary" className="mt-3">
            Save funding
          </Button>
        )}
      </form>
    </Card>
  );
}

export default function BudgetPage() {
  const { isStaff, finance: f, budget, payments, parts, addPayment, deletePayment } = useData();
  const [partId, setPartId] = useState("");
  if (!isStaff) return <Empty icon={<Lock className="size-5" />} title="Captains and mentors only">Ask a captain or mentor if you need budget figures.</Empty>;

  const b = budget ?? { base_budget: 0, student_dues: 0, additional_funding: 0, other_funding: 0 };
  const partName = (id: string | null) => (id ? (parts.find((p) => p.id === id)?.name ?? "Deleted part") : "General expense");

  const lines: [string, number, number, string?][] = [
    ["Base budget", +b.base_budget, +b.base_budget],
    ["Student dues", +b.student_dues, 0],
    ["Additional funding", +b.additional_funding, +b.additional_funding],
    ["Other funding", +b.other_funding, +b.other_funding],
    ["Total available budget", f.withDues.available, f.withoutDues.available, "total"],
    ["Money spent (recorded payments)", -f.spent, -f.spent],
    ["Committed, unpaid (Approved + Ordered)", -f.committed, -f.committed],
    ["Money remaining", f.withDues.remaining, f.withoutDues.remaining, "accent"],
    ["Need parts, not yet committed", -f.needTotal, -f.needTotal],
    ["Remaining if all Need parts are bought", f.withDues.projectedRemaining, f.withoutDues.projectedRemaining, "total"],
  ];

  const exportSummary = () =>
    downloadCsv("crabbots-budget-summary.csv", [
      ["Line", "Including student dues", "Excluding student dues"],
      ...lines.map(([l, a, c]) => [l, a.toFixed(2), c.toFixed(2)]),
      ["Total BOM cost", f.bomTotal.toFixed(2), f.bomTotal.toFixed(2)],
      ["Order total (Need + Approved + Ordered)", f.orderTotal.toFixed(2), f.orderTotal.toFixed(2)],
      ["Covered by KOP value", f.kopTotal.toFixed(2), f.kopTotal.toFixed(2)],
      ["Verified price total", f.verifiedTotal.toFixed(2), f.verifiedTotal.toFixed(2)],
      ["Arrived parts without full payment", f.arrivedUnpaid.toFixed(2), f.arrivedUnpaid.toFixed(2)],
    ]);

  return (
    <>
      <PageHeader
        title="Budget"
        subtitle="Funding, spending and commitments. Money remaining = available − spent − unpaid commitments."
        actions={
          <Button onClick={exportSummary}>
            <Download className="size-4" /> Export summary
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-[1.3fr_1fr]">
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <Th />
                <Th className="text-right">Incl. student dues</Th>
                <Th className="text-right">Excl. student dues</Th>
              </tr>
            </thead>
            <tbody>
              {lines.map(([label, a, c, style]) => (
                <tr key={label} className={cx(style && "bg-panel2/60")}>
                  <Td className={cx(style ? "font-medium" : "text-muted")}>{label}</Td>
                  {[a, c].map((v, i) => (
                    <Td key={i} className={cx("text-right", style === "accent" && "text-lg font-semibold text-accent", style === "total" && "font-medium")}>
                      <Money value={v} />
                    </Td>
                  ))}
                </tr>
              ))}
              <tr>
                <Td className="text-muted">Total BOM cost (all parts, incl. KOP {money(f.kopTotal)})</Td>
                <Td className="text-right" colSpan={2}>
                  <Money value={f.bomTotal} />
                </Td>
              </tr>
            </tbody>
          </table>
        </Card>
        <FundingForm />
      </div>

      {f.arrivedUnpaidCount > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {f.arrivedUnpaidCount} arrived part(s) worth {money(f.arrivedUnpaid)} have no matching payment. Arrived parts count as spent only through
            recorded payments, so record them (BOM → edit part → Payments) to keep Money spent accurate.
          </span>
        </div>
      )}

      <Card className="mt-4 p-5">
        <h2 className="mb-3 text-[15px] font-semibold">How each status affects the budget</h2>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
          {RULES.map(([s, text]) => (
            <div key={s} className="rounded-lg border border-line bg-panel2/40 p-3">
              <StatusBadge status={s} />
              <p className="mt-2 text-xs text-muted">{text}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="border-b border-line p-5">
          <h2 className="text-[15px] font-semibold">Payments</h2>
          <p className="text-xs text-muted">Every dollar actually spent. Link a payment to a part, or leave it as a general expense (registration, shipping, tools).</p>
          <PaymentAdder key={partId} partId={partId || null} onAdd={addPayment}>
            <Field label="Part">
              <select value={partId} onChange={(e) => setPartId(e.target.value)} className="max-w-56">
                <option value="">General expense</option>
                {parts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          </PaymentAdder>
        </div>
        {payments.length ? (
          <div className="max-h-[50vh] overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>For</Th>
                  <Th>Reference</Th>
                  <Th>Notes</Th>
                  <Th className="text-right">Amount</Th>
                  <Th />
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id}>
                    <Td className="whitespace-nowrap text-muted">{p.payment_date}</Td>
                    <Td>{partName(p.part_id)}</Td>
                    <Td className="text-muted">{p.payment_reference}</Td>
                    <Td className="text-muted">{p.notes}</Td>
                    <Td className="text-right">
                      <Money value={Number(p.amount)} />
                    </Td>
                    <Td className="text-right">
                      <Button variant="ghost" size="icon" className="hover:text-red-400" aria-label="Delete payment" onClick={() => confirm(`Delete payment of ${money(Number(p.amount))}?`) && deletePayment(p.id)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-panel2">
                  <Td colSpan={4} className="font-medium">Total spent</Td>
                  <Td className="text-right font-semibold text-accent">
                    <Money value={f.spent} />
                  </Td>
                  <Td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="px-5 py-6 text-sm text-muted">No payments recorded yet. Record one above, or from a part in the BOM.</p>
        )}
      </Card>
    </>
  );
}
