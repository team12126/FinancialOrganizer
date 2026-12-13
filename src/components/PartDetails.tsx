"use client";
import { ExternalLink, Package, Pencil, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { partTotal } from "@/lib/finance";
import type { Part } from "@/lib/types";
import { useData } from "./DataProvider";
import { Button, Modal, Money, Price, StatusBadge, buttonClass, cx } from "./ui";

/** Product photo on a white tile (store photos are shot on white), or a box icon while there's none. Pass key={src} so a new photo gets a fresh try. */
export function PartPhoto({ src, alt = "", className }: { src?: string; alt?: string; className?: string }) {
  const [broken, setBroken] = useState(false);
  const show = src && src !== "none" && !broken;
  return (
    <div className={cx("grid shrink-0 place-items-center overflow-hidden rounded-md border border-line", show ? "bg-white" : "bg-panel2", className)}>
      {show ? (
        // eslint-disable-next-line @next/next/no-img-element -- photos come from any store's CDN
        <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="size-full min-h-0 object-contain p-1.5" />
      ) : (
        <Package className="size-8 text-line-strong" aria-hidden />
      )}
    </div>
  );
}

function Rows({ title, items }: { title: string; items: [label: string, value: ReactNode][] }) {
  return (
    <section className="mt-6">
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      <dl className="text-sm">
        {items.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-6 border-t border-line py-2">
            <dt className="shrink-0 text-muted">{label}</dt>
            <dd className="min-w-0 text-right break-words">{value || "—"}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Read-only side panel with everything the BOM list leaves out. */
export function PartDetails({ part: p, paid, onEdit, onClose }: { part: Part; paid: number; onEdit: () => void; onClose: () => void }) {
  const { isStaff, isMentor, deletePart } = useData();
  return (
    <Modal title={p.name} onClose={onClose} side>
      <PartPhoto key={p.image_url} src={p.image_url} alt={p.name} className={cx("w-full", p.image_url && p.image_url !== "none" ? "aspect-[4/3]" : "h-32")} />

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <StatusBadge status={p.purchasing_status} />
        {p.product_url && (
          <a href={p.product_url} target="_blank" rel="noopener noreferrer" className={buttonClass()}>
            View at store <ExternalLink className="size-4" aria-hidden />
          </a>
        )}
      </div>
      {p.description && <p className="mt-4 text-sm leading-relaxed break-words whitespace-pre-line text-zinc-300">{p.description}</p>}

      <Rows
        title="Cost"
        items={[
          ["Quantity", <span key="q" className="num">{p.quantity}</span>],
          ["Unit price", <Price key="u" value={Number(p.unit_price)} status={p.price_status} />],
          ["Total", <Price key="t" value={partTotal(p)} status={p.price_status} />],
          // Only staff can read payments, so a student would always see $0 here.
          ...(isStaff ? [["Paid", <Money key="p" value={paid} />] as [string, ReactNode]] : []),
        ]}
      />
      <Rows
        title="Tracking"
        items={[
          ["Section", p.section],
          ["Subsystem", p.subsystem],
          ["Vendor", p.vendor],
          ["Requested by", p.requested_by],
          ["Approved by", p.approved_by],
          ["Date ordered", p.date_ordered],
          ["Date arrived", p.date_arrived],
        ]}
      />
      {p.notes && (
        <section className="mt-6">
          <h3 className="mb-1 text-sm font-semibold">Notes</h3>
          <p className="border-t border-line pt-2 text-sm break-words whitespace-pre-line text-zinc-300">{p.notes}</p>
        </section>
      )}

      {isStaff && (
        <div className="mt-6 flex gap-2">
          <Button variant="primary" onClick={onEdit} className="flex-1">
            <Pencil className="size-4" /> Edit part
          </Button>
          {isMentor && (
            <Button
              variant="danger"
              onClick={async () => {
                if (confirm(`Delete "${p.name}"? Recorded payments are kept as general expenses.`) && (await deletePart(p.id))) onClose();
              }}
            >
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
        </div>
      )}
    </Modal>
  );
}
