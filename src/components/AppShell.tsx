"use client";
import { Bot, ClipboardList, LayoutDashboard, ListTree, LogOut, Settings, ShoppingCart, Wallet } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useData } from "./DataProvider";
import { Button, Spinner, cx } from "./ui";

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
    <div className="flex items-center gap-2">
      <div className="grid size-8 place-items-center rounded-lg bg-accent text-black">
        <Bot className="size-5" />
      </div>
      <div className="leading-tight">
        <div className="text-sm font-semibold">CrabBots</div>
        <div className="text-[11px] text-muted">Purchasing Tracker</div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { me, isStaff, loading, loadError, signOut, requests } = useData();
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
                "flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors",
                active(href) ? "bg-panel2 text-white" : "text-muted hover:bg-panel2 hover:text-white",
              )}
            >
              <Icon className={cx("size-4", active(href) && "text-accent")} />
              {label}
              {href === "/requests" && isStaff && pendingCount > 0 && (
                <span className="num ml-auto rounded-full bg-accent px-1.5 text-xs font-semibold text-black">{pendingCount}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-line pt-4">
          <div className="text-sm">{me?.name || me?.email}</div>
          <div className="text-xs capitalize text-muted">{me?.role}</div>
          <Button variant="ghost" className="mt-2 -ml-3" onClick={signOut}>
            <LogOut className="size-4" /> Sign out
          </Button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-line bg-panel/95 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <Logo />
            <Button variant="ghost" onClick={signOut} aria-label="Sign out">
              <LogOut className="size-4" />
            </Button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2">
            {items.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className={cx(
                  "flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm",
                  active(href) ? "bg-panel2 text-white" : "text-muted",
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
            <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-300">
              Some data failed to load: {loadError}
              {loadError.includes("schema cache") && (
                <div className="mt-1 text-red-200">
                  The database tables don&apos;t exist yet. Run supabase/migrations/0001_init.sql in the Supabase SQL Editor, then reload.
                </div>
              )}
            </div>
          )}
          {loading && <Spinner />}
          <div hidden={loading}>{children}</div>
        </main>
      </div>
    </div>
  );
}

