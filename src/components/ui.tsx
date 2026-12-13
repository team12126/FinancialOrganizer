"use client";
import { BadgeCheck, CircleDashed, X } from "lucide-react";
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { money } from "@/lib/finance";
import { PURCHASING_STATUSES, type PriceStatus, type PurchasingStatus } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "cut bg-accent text-ink hover:bg-paper focus-visible:bg-paper",
  secondary: "cut bg-panel2 text-paper hover:bg-accent hover:text-ink focus-visible:bg-accent focus-visible:text-ink",
  ghost: "rounded-md text-muted hover:text-paper hover:bg-panel2",
  danger: "cut bg-red-500/15 text-red-300 hover:bg-red-500 hover:text-paper focus-visible:bg-red-500 focus-visible:text-paper",
};

/** Button looks, for links that should match. */
export const buttonClass = (variant: Variant = "secondary", size: "md" | "icon" = "md", className?: string) =>
  cx(
    "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap transition-[background-color,color,transform] duration-150 [--cut:0.5rem] active:translate-y-px disabled:pointer-events-none disabled:opacity-50",
    size === "icon" ? "size-8" : "h-9 px-4 text-xs font-semibold tracking-[0.08em] uppercase",
    variants[variant],
    className,
  );

export function Button({
  variant,
  size,
  className,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "md" | "icon" }) {
  return <button {...p} className={buttonClass(variant, size, className)} />;
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("cut bg-panel [--cut:1rem]", className)}>{children}</div>;
}

/** Heading row inside a card: title, optional one-line description, optional actions on the right. */
export function CardHeader({ title, description, actions, className }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cx("flex flex-wrap items-start justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-balance">{title}</h1>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export interface Kpi {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  emphasis?: boolean;
}

/** One strip of key figures, divided cells instead of a row of identical cards. */
export function Kpis({ items, className }: { items: Kpi[]; className?: string }) {
  return (
    <Card className={cx("overflow-hidden", className)}>
      <div className={cx("grid gap-px bg-line sm:grid-cols-2", items.length > 2 && "xl:grid-cols-4")}>
      {items.map((k) => (
        <div key={k.label} className="bg-panel p-5">
          <div className="flex items-center gap-2 text-sm text-muted">
            {k.icon}
            {k.label}
          </div>
          <div className={cx("num mt-2 font-display text-[30px] leading-none font-semibold tracking-tight", k.emphasis && "text-accent")}>{k.value}</div>
          {k.sub && <div className="mt-2 text-xs text-muted">{k.sub}</div>}
        </div>
      ))}
      </div>
    </Card>
  );
}

export const Money = ({ value, className }: { value: number; className?: string }) => (
  <span className={cx("num", value < 0 && "text-red-400", className)}>{money(value)}</span>
);

/** Colour per purchasing status: badge classes and the solid colour used in bars and dots. KOP is dashed: no purchase. */
export const STATUS_STYLE: Record<PurchasingStatus, { badge: string; solid: string }> = {
  Need: { badge: "bg-zinc-400/10 text-zinc-200 border-zinc-400/30", solid: "bg-zinc-300" },
  Approved: { badge: "bg-sky-400/10 text-sky-300 border-sky-400/35", solid: "bg-sky-400" },
  Ordered: { badge: "bg-accent/12 text-accent border-accent/40", solid: "bg-accent" },
  Arrived: { badge: "bg-emerald-400/10 text-emerald-300 border-emerald-400/35", solid: "bg-emerald-400" },
  "Covered by KOP": { badge: "bg-transparent text-zinc-400 border-dashed border-zinc-500", solid: "bg-zinc-600" },
};

export const StatusDot = ({ status }: { status: PurchasingStatus }) => (
  <span aria-hidden className={cx("inline-block size-2 shrink-0 rounded-full", STATUS_STYLE[status].solid)} />
);

export const StatusBadge = ({ status }: { status: PurchasingStatus }) => (
  <span className={cx("inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATUS_STYLE[status].badge)}>
    <StatusDot status={status} />
    {status}
  </span>
);

/** A status dropdown that looks like its badge, for quick inline updates. */
export function StatusSelect({ value, className, ...p }: Omit<SelectHTMLAttributes<HTMLSelectElement>, "value"> & { value: PurchasingStatus }) {
  return (
    <select {...p} value={value} className={cx("rounded-sm py-0.5 pr-7 pl-2.5 text-xs font-medium", STATUS_STYLE[value].badge, className)}>
      {PURCHASING_STATUSES.map((s) => (
        <option key={s} className="bg-panel2 text-paper">
          {s}
        </option>
      ))}
    </select>
  );
}

export const RequestBadge = ({ status }: { status: string }) => (
  <span
    className={cx(
      "inline-flex rounded-sm border px-2 py-0.5 text-xs font-medium capitalize",
      status === "approved" ? STATUS_STYLE.Arrived.badge : status === "rejected" ? "border-red-500/30 bg-red-500/10 text-red-300" : STATUS_STYLE.Ordered.badge,
    )}
  >
    {status}
  </span>
);

/** A price with its verification state: verified prices are solid, estimates are marked "~". */
export function Price({ value, status }: { value: number; status: PriceStatus }) {
  return status === "Verified" ? (
    <span className="num inline-flex items-center gap-1" title="Verified price">
      {money(value)}
      <BadgeCheck className="size-3.5 text-emerald-400" aria-label="verified" />
    </span>
  ) : (
    <span className="num inline-flex items-center gap-1 text-zinc-300" title="Estimated price">
      ~{money(value)}
      <CircleDashed className="size-3.5 text-muted" aria-label="estimated" />
    </span>
  );
}

/** A dialog in the middle of the page, or with `side`, a full-height panel on the right. */
export function Modal({ title, onClose, children, wide, side }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; side?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  useEffect(() => {
    // Move focus into the dialog so keyboard users start inside it.
    const opener = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>("input, select, textarea");
    (first ?? ref.current)?.focus();
    return () => opener?.focus({ preventScroll: true }); // and back to where they were
  }, []);
  return (
    <div className={cx("fixed inset-0 z-50 flex bg-black/70", side ? "justify-end" : "items-start justify-center overflow-y-auto p-4 sm:p-10")} onMouseDown={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          "w-full border-line-strong bg-bg shadow-[0_24px_64px_-16px_rgba(0,0,0,0.8)] outline-none",
          side ? "h-full max-w-lg overflow-y-auto border-l transition-transform duration-200 ease-out starting:translate-x-8" : cx("rounded-lg border", wide ? "max-w-5xl" : "max-w-2xl"),
        )}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className={cx("flex items-center justify-between gap-3 border-b border-line py-3 pr-3 pl-5", side && "sticky top-0 z-10 bg-bg")}>
          <h2 className={cx("min-w-0 font-semibold break-words", side && "text-lg leading-snug")}>{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close">
            <X className="size-4" />
          </Button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, className, hint }: { label: string; children: ReactNode; className?: string; hint?: string }) {
  return (
    <label className={cx("flex flex-col gap-1.5 text-sm", className)}>
      <span className="text-xs font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div className={cx("animate-pulse rounded-md bg-panel2", className)} />;

/** Loading placeholder shaped like a page: header, figures strip, table. */
export function PageSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="mt-2 h-4 w-72" />
      <Card className="mt-6 grid gap-6 p-5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i}>
            <Skeleton className="h-4 w-24" />
            <Skeleton className="mt-3 h-7 w-32" />
          </div>
        ))}
      </Card>
      <Card className="mt-4 p-5">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} className="mb-3 h-5 w-full last:mb-0" />
        ))}
      </Card>
    </div>
  );
}

export function Empty({ icon, title, children, action }: { icon?: ReactNode; title?: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-6 py-12 text-center">
      {icon && <div className="mb-1 grid size-10 place-items-center rounded-full bg-panel2 text-muted">{icon}</div>}
      {title && <p className="font-medium">{title}</p>}
      {children && <div className="max-w-md text-sm text-muted">{children}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th className={cx("sticky top-0 z-10 bg-panel2 px-3 py-2.5 text-left text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted uppercase", className)}>{children}</th>
);
export const Td = ({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) => (
  <td colSpan={colSpan} className={cx("border-t border-line px-3 py-2.5 align-middle", className)}>
    {children}
  </td>
);

export { cx };
