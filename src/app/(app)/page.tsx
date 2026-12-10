"use client";
import { Activity, AlertTriangle, PiggyBank, Receipt, ShoppingCart, Wrench } from "lucide-react";
import Link from "next/link";
import { useData } from "@/components/DataProvider";
import { DuesToggle } from "@/components/DuesToggle";
import { Card, Money, PageHeader, Stat, StatusBadge } from "@/components/ui";
import { money } from "@/lib/finance";
import { PURCHASING_STATUSES } from "@/lib/types";

const STATUS_EFFECT = {
  Need: "Order total only",
  Approved: "Committed until paid",
  Ordered: "Committed until paid",
  Arrived: "Spent via payments",
  "Covered by KOP": "Not purchased",
} as const;

export default function Dashboard() {
  const { finance: f, isStaff, includeDues, parts, requests, profiles } = useData();
  const view = includeDues ? f.withDues : f.withoutDues;
  const pct = Math.round(f.verifiedShare * 100);
  const nameOf = (id: string | null) => profiles.find((p) => p.id === id)?.name ?? "Someone";

  const activity = [
    ...parts
      .filter((p) => p.updated_at)
      .map((p) => ({ at: p.updated_at!, key: "p" + p.id, text: <>{p.name} <StatusBadge status={p.purchasing_status} /></> })),
    ...requests.map((r) => ({
      at: r.reviewed_at ?? r.created_at,
      key: "r" + r.id,
      text: r.reviewed_at ? `${r.part_name} request ${r.status} by ${nameOf(r.reviewer_id)}` : `${nameOf(r.requester_id)} requested ${r.part_name}`,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 8);

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Where our purchasing stands right now." actions={isStaff && <DuesToggle />} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat
          label="Total BOM cost"
          icon={<Wrench className="size-4" />}
          value={money(f.bomTotal)}
          hint={`${f.partCount} parts · ${money(f.kopTotal)} covered by KOP`}
        />
        <Stat
          label="Order total"
          icon={<ShoppingCart className="size-4" />}
          value={money(f.orderTotal)}
          hint={`Need ${f.byStatus.Need.count} · Approved ${f.byStatus.Approved.count} · Ordered ${f.byStatus.Ordered.count}`}
        />
        <Stat
          label="Money spent"
          icon={<Receipt className="size-4" />}
          value={isStaff ? money(f.spent) : "—"}
          hint={isStaff ? `${money(f.committed)} committed, unpaid` : "Captains & mentors only"}
        />
        <Stat
          label="Money remaining"
          icon={<PiggyBank className="size-4" />}
          accent
          value={isStaff ? <Money value={view.remaining} /> : "—"}
          hint={isStaff ? `of ${money(view.available)} available ${includeDues ? "incl." : "excl."} dues` : "Captains & mentors only"}
        />
      </div>

      <Card className="mt-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>
            <span className="font-medium">Price verification</span>{" "}
            <span className="text-muted">
              {f.verifiedCount} of {f.partCount} parts verified · {money(f.verifiedTotal)} of {money(f.bomTotal)}
            </span>
          </span>
          <span className="num font-semibold text-accent">{pct}% verified</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-panel2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">Totals include estimated prices, marked ~ throughout the app.</p>
      </Card>

      {isStaff && f.arrivedUnpaidCount > 0 && (
        <Link href="/budget" className="mt-4 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <AlertTriangle className="size-4 shrink-0" />
          {f.arrivedUnpaidCount} arrived part(s) have no payment recorded ({money(f.arrivedUnpaid)}). They don&apos;t count as spent until a
          payment is recorded.
        </Link>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-3 font-medium">By purchasing status</h2>
          <table className="w-full text-sm">
            <tbody>
              {PURCHASING_STATUSES.map((s) => (
                <tr key={s} className="border-t border-line first:border-0">
                  <td className="py-2">
                    <StatusBadge status={s} />
                  </td>
                  <td className="num py-2 text-muted">{f.byStatus[s].count} parts</td>
                  <td className="hidden py-2 text-xs text-muted sm:table-cell">{STATUS_EFFECT[s]}</td>
                  <td className="py-2 text-right">
                    <Money value={f.byStatus[s].total} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>

        <Card className="p-4">
          <h2 className="mb-3 flex items-center gap-2 font-medium">
            <Activity className="size-4 text-accent" /> Recent activity
          </h2>
          {activity.length ? (
            <ul className="flex flex-col">
              {activity.map((a) => (
                <li key={a.key} className="flex items-center justify-between gap-3 border-t border-line py-2 text-sm first:border-0">
                  <span className="flex min-w-0 items-center gap-2 truncate">{a.text}</span>
                  <span className="shrink-0 text-xs text-muted">{new Date(a.at).toLocaleDateString()}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted">
              No activity yet. <Link href="/bom" className="text-accent">Import your BOM</Link> to get started.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
