"use client";
import { CheckCheck, ChevronRight, Download, ExternalLink, PackageCheck, ShoppingCart, Truck } from "lucide-react";
import { useMemo } from "react";
import { useData } from "@/components/DataProvider";
import { useSuggestions } from "@/components/PartForm";
import { Button, Card, Kpis, Money, PageHeader, Price, StatusBadge, StatusSelect, Td, Th } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { buildCarts, money, partTotal, sumTotals } from "@/lib/finance";
import type { Part } from "@/lib/types";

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
      <StatusSelect value={p.purchasing_status} onChange={(e) => setStatus(p, e.target.value as Part["purchasing_status"])} aria-label={`Status of ${p.name}`} />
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
      <Kpis
        className="mb-6"
        items={[
          {
            label: "To order, all vendors",
            icon: <ShoppingCart className="size-4" />,
            value: money(toOrder),
            emphasis: true,
            sub: `${carts.reduce((n, c) => n + c.items.length, 0)} parts in Need or Approved`,
          },
          { label: "Ordered, awaiting arrival", icon: <Truck className="size-4" />, value: money(awaiting), sub: `${carts.reduce((n, c) => n + c.ordered.length, 0)} parts` },
        ]}
      />

      <div className="flex flex-col gap-4">
        {carts.map((c) =>
          !c.items.length && !c.ordered.length ? (
            <Card key={c.vendor} className="flex items-center justify-between gap-3 px-5 py-3.5 text-sm">
              <span className="font-medium">{c.vendor}</span>
              <span className="text-muted">Nothing to order</span>
            </Card>
          ) : (
          <Card key={c.vendor} className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
              <div>
                <h2 className="text-[15px] font-semibold">{c.vendor}</h2>
                <p className="text-xs text-muted">
                  {c.items.length} to order{c.ordered.length > 0 && ` · ${c.ordered.length} ordered`}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="flex items-baseline gap-2 text-sm text-muted">
                  Subtotal <Money value={c.subtotal} className="text-lg font-semibold text-accent" />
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
                      <tr key={p.id} className="transition-colors duration-100 hover:bg-panel2/40">
                        <Td>
                          <span className="font-medium">{p.name}</span>
                          {p.product_url && (
                            <a href={p.product_url} target="_blank" rel="noopener noreferrer" className="ml-1.5 inline-block rounded text-muted transition-colors hover:text-accent" aria-label={`Product page for ${p.name}`}>
                              <ExternalLink className="size-3.5" />
                            </a>
                          )}
                          {p.subsystem && <div className="text-xs text-muted">{p.subsystem}</div>}
                        </Td>
                        <Td className="num text-right">{p.quantity}</Td>
                        <Td className="text-right">
                          <Price value={Number(p.unit_price)} status={p.price_status} />
                        </Td>
                        <Td className="text-right font-semibold">
                          <Price value={partTotal(p)} status={p.price_status} />
                        </Td>
                        <Td>
                          {statusCell(p)}
                        </Td>
                        {isStaff && (
                          <Td>
                            <select value={c.vendor} onChange={(e) => savePart({ vendor: e.target.value }, p.id)} className="py-1 text-xs" title="Move to another vendor's cart" aria-label={`Move ${p.name} to vendor`}>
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
              <p className="px-5 py-4 text-sm text-muted">Everything from {c.vendor} has been ordered.</p>
            )}
            {c.ordered.length > 0 && (
              <details className="group border-t border-line bg-panel2/30">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3 text-sm text-muted transition-colors hover:text-paper">
                  <ChevronRight className="size-4 transition-transform duration-150 group-open:rotate-90" />
                  <PackageCheck className="size-4" /> Ordered, awaiting arrival
                  <span className="num ml-auto">
                    {c.ordered.length} parts · {money(c.orderedTotal)}
                  </span>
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
          ),
        )}
      </div>
    </>
  );
}
