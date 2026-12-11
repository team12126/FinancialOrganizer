"use client";
import { AlertTriangle, ArrowRight, Check, ClipboardList, FileUp, Package, PiggyBank, Receipt, ShoppingCart, Wrench, X } from "lucide-react";
import Link from "next/link";
import { Suspense, useState, type ReactNode } from "react";
import { useData } from "@/components/DataProvider";
import { DuesToggle } from "@/components/DuesToggle";
import { Card, CardHeader, Kpis, Money, PageHeader, STATUS_STYLE, Skeleton, StatusDot, cx, type Kpi } from "@/components/ui";
import { money, type FinanceSummary } from "@/lib/finance";
import { PURCHASING_STATUSES } from "@/lib/types";

const STATUS_EFFECT = {
  Need: "Order total only",
  Approved: "Committed until paid",
  Ordered: "Committed until paid",
  Arrived: "Spent via payments",
  "Covered by KOP": "Not purchased",
} as const;

const pctOf = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/** Available budget split into spent, committed and remaining; overspend extends past a marker at the budget line. */
function BudgetBar({ f, includeDues }: { f: FinanceSummary; includeDues: boolean }) {
  const view = includeDues ? f.withDues : f.withoutDues;
  const used = f.spent + f.committed;
  const scale = Math.max(view.available, used);
  const over = used - view.available;
  const segments = [
    { label: "Spent", value: f.spent, className: "bg-accent" },
    { label: "Committed, unpaid", value: f.committed, className: "bg-[repeating-linear-gradient(-45deg,#ff7900_0_4px,#8a4100_4px_8px)]" },
    { label: "Remaining", value: Math.max(0, view.remaining), className: "bg-emerald-500/70" },
  ];

  return (
    <Card className="p-5">
      <CardHeader
        title="Budget"
        description={`${money(view.available)} available ${includeDues ? "including" : "excluding"} student dues`}
        actions={
          <Link href="/budget" className="inline-flex items-center gap-1 text-sm text-muted transition-colors hover:text-white">
            Details <ArrowRight className="size-3.5" />
          </Link>
        }
      />
      <div className="relative mt-5">
        <div
          className="flex h-3 overflow-hidden rounded-full bg-panel2"
          role="img"
          aria-label={`Spent ${money(f.spent)}, committed ${money(f.committed)}, remaining ${money(view.remaining)} of ${money(view.available)}`}
        >
          {segments.map((s) => (
            <div key={s.label} className={s.className} style={{ width: `${pctOf(s.value, scale)}%` }} />
          ))}
          {over > 0 && <div className="bg-red-500" style={{ width: `${pctOf(over, scale)}%` }} />}
        </div>
        {over > 0 && <div aria-hidden className="absolute -top-1 -bottom-1 w-0.5 bg-white" style={{ left: `${pctOf(view.available, scale)}%` }} />}
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 md:grid-cols-4">
        {segments.map((s) => (
          <div key={s.label}>
            <dt className="flex items-center gap-2 text-xs text-muted">
              <span aria-hidden className={cx("size-2.5 rounded-sm", s.className)} />
              {s.label}
            </dt>
            <dd className="num mt-1 text-lg font-semibold">
              <Money value={s.label === "Remaining" ? view.remaining : s.value} />
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted">If every Need part is bought</dt>
          <dd className="num mt-1 text-lg font-semibold">
            <Money value={view.projectedRemaining} className={view.projectedRemaining >= 0 ? "text-zinc-300" : undefined} />
          </dd>
        </div>
      </dl>
      {over > 0 && (
        <p className="mt-4 flex items-center gap-2 text-sm text-red-300">
          <AlertTriangle className="size-4" /> Spending and commitments exceed the budget by {money(over)}.
        </p>
      )}
    </Card>
  );
}

function StatusBreakdown({ f }: { f: FinanceSummary }) {
  return (
    <Card className="p-5">
      <CardHeader title="By purchasing status" description={`${f.partCount} parts · share of BOM cost`} />
      <div className="mt-5 flex h-2 gap-0.5 overflow-hidden rounded-full" role="img" aria-label="BOM cost by status">
        {PURCHASING_STATUSES.map((s) =>
          f.byStatus[s].total > 0 ? <div key={s} className={STATUS_STYLE[s].solid} style={{ width: `${pctOf(f.byStatus[s].total, f.bomTotal)}%` }} /> : null,
        )}
        {f.bomTotal === 0 && <div className="w-full bg-panel2" />}
      </div>
      <ul className="mt-4">
        {PURCHASING_STATUSES.map((s) => (
          <li key={s} className="flex items-center gap-3 border-t border-line py-2.5 text-sm first:border-0">
            <StatusDot status={s} />
            <span className="w-32 shrink-0 font-medium">{s}</span>
            <span className="hidden min-w-0 flex-1 truncate text-xs text-muted sm:block">{STATUS_EFFECT[s]}</span>
            <span className="num ml-auto w-16 text-right text-muted">{f.byStatus[s].count}</span>
            <span className="num w-12 text-right text-xs text-muted">{Math.round(pctOf(f.byStatus[s].total, f.bomTotal))}%</span>
            <Money value={f.byStatus[s].total} className="w-28 text-right font-medium" />
          </li>
        ))}
      </ul>
      <div className="mt-4 border-t border-line pt-4">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium">Price verification</span>
          <span className="num text-muted">
            {f.verifiedCount} of {f.partCount} parts · <span className="font-semibold text-white">{Math.round(f.verifiedShare * 100)}% of cost</span>
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-panel2" role="progressbar" aria-label="Share of BOM cost with verified prices" aria-valuenow={Math.round(f.verifiedShare * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full bg-emerald-400" style={{ width: `${f.verifiedShare * 100}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">Estimated prices still count in every total and are marked ~.</p>
      </div>
    </Card>
  );
}

interface Event {
  at: string;
  key: string;
  icon: ReactNode;
  text: ReactNode;
  href: string;
}

const dayLabel = (iso: string, now: number) => {
  const d = new Date(iso);
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86_400_000);
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: d.getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
};

const timeAgo = (iso: string, now: number) => {
  const m = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 24 * 60) return `${Math.round(m / 60)}h ago`;
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

function RecentActivity() {
  const { parts, requests, profiles } = useData();
  const [now] = useState(() => Date.now());
  const nameOf = (id: string | null) => profiles.find((p) => p.id === id)?.name || "Someone";
  const iconBox = (node: ReactNode, tone = "text-muted") => <span className={cx("grid size-7 shrink-0 place-items-center rounded-full bg-panel2", tone)}>{node}</span>;

  const events: Event[] = [
    ...parts
      .filter((p) => p.updated_at)
      .map((p) => {
        const added = p.created_at && Math.abs(new Date(p.updated_at!).getTime() - new Date(p.created_at).getTime()) < 2000;
        return {
          at: p.updated_at!,
          key: "p" + p.id,
          href: "/bom",
          icon: iconBox(<Package className="size-3.5" />),
          text: (
            <>
              <span className="font-medium text-white">{p.name}</span> {added ? "added as" : "is now"}{" "}
              <span className="inline-flex items-center gap-1.5 text-white">
                <StatusDot status={p.purchasing_status} />
                {p.purchasing_status}
              </span>
            </>
          ),
        };
      }),
    ...requests.map((r) => ({
      at: r.reviewed_at ?? r.created_at,
      key: "r" + r.id,
      href: "/requests",
      icon:
        r.status === "approved"
          ? iconBox(<Check className="size-3.5" />, "text-emerald-400")
          : r.status === "rejected"
            ? iconBox(<X className="size-3.5" />, "text-red-400")
            : iconBox(<ClipboardList className="size-3.5" />, "text-accent"),
      text: r.reviewed_at ? (
        <>
          <span className="font-medium text-white">{r.part_name}</span> {r.status} by {nameOf(r.reviewer_id)}
        </>
      ) : (
        <>
          {nameOf(r.requester_id)} requested <span className="font-medium text-white">{r.part_name}</span>
        </>
      ),
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 10);

  const groups = events.reduce<{ day: string; items: Event[] }[]>((acc, e) => {
    const day = dayLabel(e.at, now);
    if (acc.at(-1)?.day === day) acc.at(-1)!.items.push(e);
    else acc.push({ day, items: [e] });
    return acc;
  }, []);

  return (
    <Card className="p-5">
      <CardHeader title="Recent activity" description="Latest part changes and purchase requests" />
      {groups.length ? (
        <div className="mt-4 flex flex-col gap-4">
          {groups.map((g) => (
            <section key={g.day}>
              <h3 className="mb-1 text-xs font-medium text-muted">{g.day}</h3>
              <ul>
                {g.items.map((e) => (
                  <li key={e.key}>
                    <Link href={e.href} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-zinc-300 transition-colors hover:bg-panel2/60">
                      {e.icon}
                      <span className="min-w-0 flex-1 truncate">{e.text}</span>
                      <time dateTime={e.at} title={new Date(e.at).toLocaleString()} className="num shrink-0 text-xs text-muted">
                        {timeAgo(e.at, now)}
                      </time>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="mt-6 flex flex-col items-start gap-3 text-sm text-muted">
          Nothing has happened yet. Import your spreadsheet to fill the BOM.
          <Link href="/bom" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 font-semibold text-black transition-colors hover:bg-accent-hover">
            <FileUp className="size-4" /> Import BOM
          </Link>
        </div>
      )}
    </Card>
  );
}

export default function Dashboard() {
  const { finance: f, isStaff, includeDues } = useData();
  const view = includeDues ? f.withDues : f.withoutDues;
  const icon = (node: ReactNode) => <span className="text-muted">{node}</span>;

  const kpis: Kpi[] = [
    { label: "Total BOM cost", icon: icon(<Wrench className="size-4" />), value: money(f.bomTotal), sub: `${f.partCount} parts · ${money(f.kopTotal)} covered by KOP` },
    {
      label: "Order total",
      icon: icon(<ShoppingCart className="size-4" />),
      value: money(f.orderTotal),
      sub: `Need ${f.byStatus.Need.count} · Approved ${f.byStatus.Approved.count} · Ordered ${f.byStatus.Ordered.count}`,
    },
  ];
  if (isStaff)
    kpis.push(
      { label: "Money spent", icon: icon(<Receipt className="size-4" />), value: money(f.spent), sub: `${money(f.committed)} committed, not yet paid` },
      {
        label: "Money remaining",
        icon: icon(<PiggyBank className="size-4" />),
        value: <Money value={view.remaining} />,
        sub: `of ${money(view.available)} ${includeDues ? "incl." : "excl."} student dues`,
        emphasis: view.remaining >= 0,
      },
    );

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Where team purchasing stands right now." actions={isStaff && <DuesToggle />} />

      <Kpis items={kpis} />

      {isStaff && f.arrivedUnpaidCount > 0 && (
        <Link
          href="/budget"
          className="mt-4 flex items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100 transition-colors hover:bg-amber-500/15"
        >
          <AlertTriangle className="size-4 shrink-0 text-amber-400" />
          <span className="flex-1">
            {f.arrivedUnpaidCount} arrived part{f.arrivedUnpaidCount === 1 ? " has" : "s have"} no payment recorded ({money(f.arrivedUnpaid)}). They
            don&apos;t count as spent until one is.
          </span>
          <ArrowRight className="size-4 shrink-0" />
        </Link>
      )}

      {isStaff && (
        <div className="mt-4">
          <BudgetBar f={f} includeDues={includeDues} />
        </div>
      )}

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.15fr_1fr]">
        <StatusBreakdown f={f} />
        <Suspense
          fallback={
            <Card className="p-5">
              <CardHeader title="Recent activity" description="Latest part changes and purchase requests" />
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="mt-4 h-7 w-full" />
              ))}
            </Card>
          }
        >
          <RecentActivity />
        </Suspense>
      </div>
    </>
  );
}
