"use client";
import { AlertTriangle, ClipboardList, LayoutDashboard, ListTree, LogOut, RotateCw, Settings, ShoppingCart, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useData } from "./DataProvider";
import { Button, PageSkeleton, cx } from "./ui";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/bom", label: "Bill of Materials", icon: ListTree },
  { href: "/carts", label: "Vendor Carts", icon: ShoppingCart },
  { href: "/requests", label: "Purchase Requests", icon: ClipboardList },
  { href: "/budget", label: "Budget", icon: Wallet, staff: true },
  { href: "/settings", label: "Settings", icon: Settings },
];

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <Image src="/crabbots-mark.svg" alt="" width={34} height={33} priority />
      <div className="leading-tight">
        <div className="font-display text-[15px] font-semibold tracking-wide uppercase">CrabBots</div>
        <div className="text-[11px] tracking-[0.08em] text-muted uppercase">Purchasing</div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { me, isStaff, loading, loadError, signOut, requests, reload } = useData();
  const pendingCount = requests.filter((r) => r.status === "pending").length;
  const items = NAV.filter((n) => !n.staff || isStaff);
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="flex min-h-screen w-full">
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-line bg-panel p-4 lg:flex">
        <Logo />
        <nav className="mt-8 flex flex-col gap-1">
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={cx(
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors duration-150",
                active(href) ? "bg-panel2 font-medium text-paper" : "text-muted hover:bg-panel2/60 hover:text-paper",
              )}
            >
              <Icon className={cx("size-4", active(href) && "text-accent")} />
              {label}
              {href === "/requests" && isStaff && pendingCount > 0 && (
                <span className="num ml-auto rounded-full bg-accent px-1.5 text-xs font-semibold text-ink">{pendingCount}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex items-center gap-3 border-t border-line pt-4">
          <div aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-panel2 text-xs font-semibold uppercase">
            {(me?.name || me?.email || "?").slice(0, 1)}
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm">{me?.name || me?.email}</div>
            <div className="text-xs text-muted capitalize">{me?.role}</div>
          </div>
          <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out" title="Sign out">
            <LogOut className="size-4" />
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-panel/95 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Logo />
            <Button variant="ghost" size="icon" onClick={signOut} aria-label="Sign out">
              <LogOut className="size-4" />
            </Button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
            {items.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cx(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition-colors duration-150",
                  active(href) ? "bg-panel2 text-paper" : "text-muted",
                )}
              >
                <Icon className={cx("size-4", active(href) && "text-accent")} />
                {label}
              </Link>
            ))}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 p-4 sm:p-6 lg:p-8">
          {loadError && (
            <div role="alert" className="mb-6 flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-400" />
              <div className="min-w-0 flex-1">
                <p className="font-medium text-red-100">Some data failed to load</p>
                <p className="mt-0.5">{loadError}</p>
                {loadError.includes("schema cache") && (
                  <p className="mt-1">A database script hasn&apos;t been run yet. Run the scripts in supabase/migrations in the Supabase SQL Editor, in order.</p>
                )}
                {loadError.includes("permission denied") && (
                  <p className="mt-1">Run supabase/migrations/0002_grants.sql in the Supabase SQL Editor.</p>
                )}
              </div>
              <Button onClick={reload}>
                <RotateCw className="size-4" /> Retry
              </Button>
            </div>
          )}
          {loading && <PageSkeleton />}
          <div hidden={loading}>{children}</div>
        </main>
      </div>
    </div>
  );
}

