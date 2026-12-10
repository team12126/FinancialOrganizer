"use client";
import { BadgeCheck, CircleDashed, Loader2, X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";
import { money } from "@/lib/finance";
import type { PriceStatus, PurchasingStatus } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-accent text-black hover:bg-[#ff8f2b] font-semibold",
  secondary: "bg-panel2 border border-line hover:border-[#3a3a3a] text-white",
  ghost: "text-muted hover:text-white hover:bg-panel2",
  danger: "bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20",
};

export function Button({ variant = "secondary", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...p}
      className={cx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors disabled:opacity-50 disabled:pointer-events-none",
        variants[variant],
        className,
      )}
    />
  );
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cx("rounded-xl border border-line bg-panel", className)}>{children}</div>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, accent, icon }: { label: string; value: ReactNode; hint?: ReactNode; accent?: boolean; icon?: ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex items-center justify-between text-xs uppercase tracking-wide text-muted">
        {label}
        {icon}
      </div>
      <div className={cx("num mt-2 text-2xl font-semibold", accent && "text-accent")}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </Card>
  );
}

export const Money = ({ value, className }: { value: number; className?: string }) => (
  <span className={cx("num", value < 0 && "text-red-400", className)}>{money(value)}</span>
);

const statusStyle: Record<PurchasingStatus, string> = {
  Need: "bg-zinc-500/15 text-zinc-300 border-zinc-500/30",
  Approved: "bg-sky-500/15 text-sky-300 border-sky-500/30",
  Ordered: "bg-accent/15 text-accent border-accent/40",
  Arrived: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  "Covered by KOP": "bg-violet-500/15 text-violet-300 border-violet-500/30",
};

export const StatusBadge = ({ status }: { status: PurchasingStatus }) => (
  <span className={cx("inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", statusStyle[status])}>{status}</span>
);

export const RequestBadge = ({ status }: { status: string }) => (
  <span
    className={cx(
      "inline-flex rounded-full border px-2 py-0.5 text-xs font-medium capitalize",
      status === "approved" ? statusStyle.Arrived : status === "rejected" ? "bg-red-500/10 text-red-300 border-red-500/30" : statusStyle.Need,
    )}
  >
    {status}
  </span>
);

/** A price with its verification state: verified prices are solid, estimates are marked "~ est". */
export function Price({ value, status }: { value: number; status: PriceStatus }) {
  return status === "Verified" ? (
    <span className="num inline-flex items-center gap-1" title="Verified price">
      {money(value)}
      <BadgeCheck className="size-3.5 text-emerald-400" aria-label="verified" />
    </span>
  ) : (
    <span className="num inline-flex items-center gap-1 italic text-zinc-300" title="Estimated price">
      ~{money(value)}
      <CircleDashed className="size-3.5 text-muted" aria-label="estimated" />
    </span>
  );
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 sm:p-10" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx("w-full rounded-xl border border-line bg-panel shadow-2xl", wide ? "max-w-5xl" : "max-w-2xl")}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="font-semibold">{title}</h2>
          <Button variant="ghost" onClick={onClose} aria-label="Close">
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
    <label className={cx("flex flex-col gap-1 text-sm", className)}>
      <span className="text-xs text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const Spinner = ({ label = "Loading…" }: { label?: string }) => (
  <div className="flex items-center gap-2 p-8 text-sm text-muted">
    <Loader2 className="size-4 animate-spin" /> {label}
  </div>
);

export const Empty = ({ children }: { children: ReactNode }) => (
  <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-muted">{children}</div>
);

export const Th = ({ children, className }: { children?: ReactNode; className?: string }) => (
  <th className={cx("sticky top-0 z-10 bg-panel2 px-3 py-2 text-left text-xs font-medium uppercase tracking-wide text-muted", className)}>{children}</th>
);
export const Td = ({ children, className, colSpan }: { children?: ReactNode; className?: string; colSpan?: number }) => (
  <td colSpan={colSpan} className={cx("border-t border-line px-3 py-2 align-middle", className)}>{children}</td>
);

export { cx };
