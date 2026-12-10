"use client";
import { CheckCheck, Download, ExternalLink, PackageCheck } from "lucide-react";
import { useMemo } from "react";
import { useData } from "@/components/DataProvider";
import { useSuggestions } from "@/components/PartForm";
import { Button, Card, Money, PageHeader, Price, Stat, StatusBadge, Td, Th } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { buildCarts, money, partTotal, sumTotals } from "@/lib/finance";
import { PURCHASING_STATUSES, type Part } from "@/lib/types";

const today = () => new Date().toISOString().slice(0, 10);

export default function CartsPage() {
  const { parts, isStaff, savePart, updateParts } = useData();
  const { vendors } = useSuggestions();
  const carts = useMemo(() => buildCarts(parts), [parts]);
  const toOrder = sumTotals(carts.flatMap((c) => c.items));
  const awaiting = sumTotals(carts.flatMap((c) => c.ordered));

  const exportCarts = () =>
    downloadCsv("crabbots-vendor-carts.csv", [
      ["Vendor", "Part Name", "Quantity", "Unit Price", "Total Price", "Price Verification", "Purchasing Status", "Product URL"],
      ...carts.flatMap((c) =>
        [...c.items, ...c.ordered].map((p) => [c.vendor, p.name, p.quantity, p.unit_price, partTotal(p).toFixed(2), p.price_status, p.purchasing_status, p.product_url]),
      ),
    ]);

  const setStatus = (p: Part, s: Part["purchasing_status"]) =>
    savePart(
      {
        purchasing_status: s,
        ...(s === "Ordered" && !p.date_ordered && { date_ordered: today() }),
        ...(s === "Arrived" && !p.date_arrived && { date_arrived: today() }),
      },
      p.id,
    );

  const statusCell = (p: Part) =>
    isStaff ? (
      <select value={p.purchasing_status} onChange={(e) => setStatus(p, e.target.value as Part["purchasing_status"])} className="py-1 text-xs" aria-label={`Status of ${p.name}`}>
        {PURCHASING_STATUSES.map((s) => <option key={s}>{s}</option>)}
      </select>
    ) : (
      <StatusBadge status={p.purchasing_status} />
    );

  return (
    <>
      <PageHeader
        title="Vendor Carts"
        subtitle="Parts still to buy, grouped by vendor. Covered-by-KOP and arrived parts are left out. Nothing here places a real order."
        actions={
          <Button onClick={exportCarts}>
            <Download className="size-4" /> Export carts
          </Button>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Stat label="To order, all vendors" value={money(toOrder)} accent hint={`${carts.reduce((n, c) => n + c.items.length, 0)} parts in Need or Approved`} />
        <Stat label="Ordered, awaiting arrival" value={money(awaiting)} hint={`${carts.reduce((n, c) => n + c.ordered.length, 0)} parts`} />
      </div>

      <div className="flex flex-col gap-4">
        {carts.map((c) => (
          <Card key={c.vendor} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div>
                <h2 className="font-semibold">{c.vendor}</h2>
                <p className="text-xs text-muted">
                  {c.items.length} to order{c.ordered.length > 0 && ` · ${c.ordered.length} ordered`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm text-muted">
                  Subtotal <Money value={c.subtotal} className="ml-1 text-lg font-semibold text-accent" />
                </span>
                {isStaff && c.items.length > 0 && (
                  <Button
                    variant="primary"
                    onClick={() =>
                      confirm(`Mark all ${c.items.length} parts in the ${c.vendor} cart as Ordered (${money(c.subtotal)})?`) &&
                      updateParts(
                        c.items.map((p) => p.id),
                        { purchasing_status: "Ordered", date_ordered: today() },
                      )
                    }
                  >
                    <CheckCheck className="size-4" /> Mark cart ordered
                  </Button>
                )}
              </div>
            </div>
            {c.items.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr>
                      <Th>Part</Th>
                      <Th className="text-right">Qty</Th>
                      <Th className="text-right">Unit price</Th>
                      <Th className="text-right">Total</Th>
                      <Th>Status</Th>
                      {isStaff && <Th>Vendor</Th>}
                    </tr>
                  </thead>
                  <tbody>
                    {c.items.map((p) => (
                      <tr key={p.id}>
                        <Td>
                          <span className="font-medium">{p.name}</span>
                          {p.product_url && (
                            <a href={p.product_url} target="_blank" rel="noopener noreferrer" className="ml-1.5 inline-block text-muted hover:text-accent" aria-label="Product page">
                              <ExternalLink className="size-3.5" />
                            </a>
                          )}
                          {p.subsystem && <div className="text-xs text-muted">{p.subsystem}</div>}
                        </Td>
                        <Td className="num text-right">{p.quantity}</Td>
                        <Td className="text-right">
                          <Price value={Number(p.unit_price)} status={p.price_status} />
                        </Td>
                        <Td className="text-right font-medium">
                          <Price value={partTotal(p)} status={p.price_status} />
                        </Td>
                        <Td>
                          {statusCell(p)}
                        </Td>
                        {isStaff && (
                          <Td>
                            <select value={c.vendor} onChange={(e) => savePart({ vendor: e.target.value }, p.id)} className="py-1 text-xs" aria-label={`Move ${p.name} to vendor`}>
                              {[...new Set([c.vendor, ...vendors])].map((v) => <option key={v}>{v}</option>)}
                            </select>
                          </Td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-4 py-4 text-sm text-muted">Nothing left to order from {c.vendor}.</p>
            )}
            {c.ordered.length > 0 && (
              <details className="border-t border-line bg-panel2/40">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 text-sm text-muted hover:text-white">
                  <PackageCheck className="size-4" /> Ordered, awaiting arrival: {c.ordered.length} parts · {money(c.orderedTotal)}
                </summary>
                <table className="w-full text-sm">
                  <tbody>
                    {c.ordered.map((p) => (
                      <tr key={p.id}>
                        <Td>{p.name}</Td>
                        <Td className="num text-right">{p.quantity}</Td>
                        <Td className="text-right">
                          <Price value={partTotal(p)} status={p.price_status} />
                        </Td>
                        <Td className="whitespace-nowrap text-muted">Ordered {p.date_ordered ?? "—"}</Td>
                        <Td>
                          {statusCell(p)}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            )}
          </Card>
        ))}
      </div>
    </>
  );
}
