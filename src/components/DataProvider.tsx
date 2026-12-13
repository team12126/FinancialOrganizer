"use client";
/**
 * Loads all team data once and exposes mutations. Every mutation writes to Supabase first
 * (RLS decides if it's allowed) and only then updates local state, so the finance summary,
 * which is recomputed from local state, always reflects what the database accepted.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { computeFinance, partTotal, type FinanceSummary } from "@/lib/finance";
import { createClient } from "@/lib/supabase/client";
import type { ApprovalHistory, BudgetSettings, Part, PartInput, Payment, Profile, PurchaseRequest, Role } from "@/lib/types";

type Notice = { id: number; text: string; kind: "ok" | "error" };
type Res<T> = { data: T | null; error: { message: string } | null };

export type RequestInput = Pick<
  PurchaseRequest,
  "part_name" | "description" | "quantity" | "estimated_price" | "subsystem" | "preferred_vendor" | "product_url" | "justification"
>;

interface DataCtx {
  loading: boolean;
  loadError: string | null;
  me: Profile | null;
  isStaff: boolean;
  isMentor: boolean;
  parts: Part[];
  payments: Payment[];
  budget: BudgetSettings | null;
  requests: PurchaseRequest[];
  history: ApprovalHistory[];
  profiles: Profile[];
  finance: FinanceSummary;
  includeDues: boolean;
  setIncludeDues: (v: boolean) => void;
  reload: () => Promise<void>;
  notify: (text: string, kind?: "ok" | "error") => void;
  savePart: (input: Partial<PartInput>, id?: string) => Promise<Part | null>;
  updateParts: (ids: string[], patch: Partial<PartInput>) => Promise<boolean>;
  deletePart: (id: string) => Promise<boolean>;
  importParts: (parts: PartInput[], recordPayments: boolean) => Promise<number | null>;
  addPayment: (p: Omit<Payment, "id" | "created_at">) => Promise<boolean>;
  deletePayment: (id: string) => Promise<boolean>;
  saveBudget: (b: Omit<BudgetSettings, "updated_at">) => Promise<boolean>;
  submitRequest: (r: RequestInput) => Promise<boolean>;
  reviewRequest: (id: string, decision: "approved" | "rejected", notes: string) => Promise<boolean>;
  setRole: (id: string, role: Role) => Promise<boolean>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<DataCtx | null>(null);

export const useData = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error("useData must be used inside DataProvider");
  return c;
};

export function DataProvider({ children }: { children: ReactNode }) {
  const [supabase] = useState(createClient);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [me, setMe] = useState<Profile | null>(null);
  const [parts, setParts] = useState<Part[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [budget, setBudget] = useState<BudgetSettings | null>(null);
  const [requests, setRequests] = useState<PurchaseRequest[]>([]);
  const [history, setHistory] = useState<ApprovalHistory[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [includeDues, setIncludeDues] = useState(true);
  const [notices, setNotices] = useState<Notice[]>([]);

  const notify = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setNotices((n) => [...n, { id, text, kind }]);
    setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), kind === "error" ? 8000 : 3000);
  }, []);

  /** Unwraps a Supabase result; shows the error and returns null on failure. */
  const run = useCallback(
    async <T,>(q: PromiseLike<Res<T>>, okText?: string): Promise<T | null> => {
      const { data, error } = await q;
      if (error) {
        notify(error.message, "error");
        return null;
      }
      if (okText) notify(okText);
      return data;
    },
    [notify],
  );

  const reload = useCallback(async () => {
    setLoadError(null);
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      window.location.href = "/login";
      return;
    }
    // shortcut: PostgREST returns at most 1000 rows per request by default; add .range() paging if the BOM ever exceeds that.
    const [prof, pts, pays, bud, reqs, hist, profs] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", auth.user.id).single(),
      supabase.from("parts").select("*").order("name"),
      supabase.from("payments").select("*").order("payment_date", { ascending: false }),
      supabase.from("budget_settings").select("*").maybeSingle(),
      supabase.from("purchase_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("approval_history").select("*").order("created_at", { ascending: false }),
      supabase.from("profiles").select("*").order("name"),
    ]);
    const err = [prof, pts, pays, bud, reqs, hist, profs].find((r) => r.error)?.error;
    if (err) setLoadError(err.message);
    setMe(prof.data as Profile);
    setParts((pts.data ?? []) as Part[]);
    setPayments((pays.data ?? []) as Payment[]);
    setBudget((bud.data ?? null) as BudgetSettings | null);
    setRequests((reqs.data ?? []) as PurchaseRequest[]);
    setHistory((hist.data ?? []) as ApprovalHistory[]);
    setProfiles((profs.data ?? []) as Profile[]);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial data load
    reload();
  }, [reload]);

  const finance = useMemo(() => computeFinance(parts, payments, budget), [parts, payments, budget]);
  const isStaff = me?.role === "captain" || me?.role === "mentor";
  const isMentor = me?.role === "mentor";

  const replaceParts = (updated: Part[]) => {
    const byId = new Map(updated.map((p) => [p.id, p]));
    setParts((ps) => ps.map((p) => byId.get(p.id) ?? p));
  };

  const value: DataCtx = {
    loading, loadError, me, isStaff, isMentor, parts, payments, budget, requests, history, profiles, finance,
    includeDues, setIncludeDues, reload, notify,

    async savePart(input, id) {
      const old = id ? parts.find((p) => p.id === id) : undefined;
      // A new product link means a new photo: clear it so the BOM looks it up again.
      if (old?.image_url !== undefined && input.product_url !== undefined && input.product_url !== old.product_url && input.image_url === undefined) input = { ...input, image_url: "" };
      const q = id
        ? supabase.from("parts").update(input).eq("id", id).select().single()
        : supabase.from("parts").insert(input).select().single();
      const p = await run<Part>(q, id ? undefined : "Part added");
      if (p) {
        if (id) replaceParts([p]);
        else setParts((ps) => [...ps, p]);
      }
      return p;
    },

    async updateParts(ids, patch) {
      const rows = await run<Part[]>(supabase.from("parts").update(patch).in("id", ids).select());
      if (!rows) return false;
      if (rows.length < ids.length) notify(`Only ${rows.length} of ${ids.length} parts were updated (permission?)`, "error");
      replaceParts(rows);
      return true;
    },

    async deletePart(id) {
      const rows = await run<Part[]>(supabase.from("parts").delete().eq("id", id).select());
      if (!rows) return false;
      if (!rows.length) {
        notify("Part was not deleted: only mentors can delete parts", "error");
        return false;
      }
      setParts((ps) => ps.filter((p) => p.id !== id));
      setPayments((ps) => ps.map((p) => (p.part_id === id ? { ...p, part_id: null } : p)));
      notify("Part deleted");
      return true;
    },

    async importParts(input, recordPayments) {
      const inserted: Part[] = [];
      for (let i = 0; i < input.length; i += 500) {
        const rows = await run<Part[]>(supabase.from("parts").insert(input.slice(i, i + 500)).select());
        if (!rows) break;
        inserted.push(...rows);
      }
      setParts((ps) => [...ps, ...inserted]);
      if (recordPayments) {
        const pays = inserted
          .filter((p) => (p.purchasing_status === "Ordered" || p.purchasing_status === "Arrived") && partTotal(p) > 0)
          .map((p) => ({
            part_id: p.id,
            amount: partTotal(p),
            payment_date: p.date_ordered ?? new Date().toISOString().slice(0, 10),
            notes: "Recorded from spreadsheet import",
          }));
        if (pays.length) {
          const rows = await run<Payment[]>(supabase.from("payments").insert(pays).select());
          if (rows) setPayments((ps) => [...rows, ...ps]);
        }
      }
      if (inserted.length < input.length) notify(`Imported ${inserted.length} of ${input.length} rows; the rest failed`, "error");
      else notify(`Imported ${inserted.length} parts`);
      return inserted.length;
    },

    async addPayment(p) {
      const row = await run<Payment>(supabase.from("payments").insert(p).select().single(), "Payment recorded");
      if (row) setPayments((ps) => [row, ...ps]);
      return !!row;
    },

    async deletePayment(id) {
      const rows = await run<Payment[]>(supabase.from("payments").delete().eq("id", id).select(), "Payment removed");
      if (rows) setPayments((ps) => ps.filter((p) => p.id !== id));
      return !!rows;
    },

    async saveBudget(b) {
      const row = await run<BudgetSettings>(supabase.from("budget_settings").update(b).eq("id", 1).select().single(), "Budget saved");
      if (row) setBudget(row);
      return !!row;
    },

    async submitRequest(r) {
      const row = await run<PurchaseRequest>(supabase.from("purchase_requests").insert(r).select().single(), "Request submitted");
      if (row) setRequests((rs) => [row, ...rs]);
      return !!row;
    },

    async reviewRequest(id, decision, notes) {
      // A rejection returns null data on success, so check error directly instead of using run().
      const { error } = await supabase.rpc("review_request", { p_request_id: id, p_decision: decision, p_notes: notes });
      if (error) {
        notify(error.message, "error");
        return false;
      }
      notify(decision === "approved" ? "Approved and added to BOM" : "Request rejected");
      await reload();
      return true;
    },

    async setRole(id, role) {
      const row = await run<Profile>(supabase.from("profiles").update({ role }).eq("id", id).select().single(), "Role updated");
      if (row) setProfiles((ps) => ps.map((p) => (p.id === id ? row : p)));
      return !!row;
    },

    async signOut() {
      await supabase.auth.signOut();
      window.location.href = "/login";
    },
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="fixed right-4 bottom-4 z-[60] flex max-w-sm flex-col gap-2" aria-live="polite">
        {notices.map((n) => (
          <div
            key={n.id}
            className={`rounded-lg border px-4 py-2 text-sm shadow-lg ${n.kind === "error" ? "border-red-500/40 bg-red-950 text-red-200" : "border-line bg-panel2 text-paper"}`}
          >
            {n.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
