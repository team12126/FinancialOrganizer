"use client";
import { Bot } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button, Card, Field } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    if (mode === "signin") {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setMsg({ text: error.message, error: true });
      else window.location.href = "/";
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name: name.trim() }, emailRedirectTo: `${window.location.origin}/auth/callback` },
      });
      if (error) setMsg({ text: error.message, error: true });
      else if (data.session) window.location.href = "/";
      else setMsg({ text: "Check your email to confirm your account, then sign in." });
    }
    setBusy(false);
  }

  return (
    <div className="grid min-h-screen place-items-center p-4">
      <Card className="w-full max-w-sm p-6">
        <div className="mb-6 flex items-center gap-2">
          <div className="grid size-9 place-items-center rounded-lg bg-accent text-black">
            <Bot className="size-5" />
          </div>
          <div>
            <div className="font-semibold">CrabBots Purchasing Tracker</div>
            <div className="text-xs text-muted">{mode === "signin" ? "Sign in to continue" : "Create a team account"}</div>
          </div>
        </div>
        <form onSubmit={submit} className="flex flex-col gap-3">
          {mode === "signup" && (
            <Field label="Full name">
              <input required value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
            </Field>
          )}
          <Field label="Email">
            <input required type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </Field>
          <Field label="Password">
            <input
              required
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
            />
          </Field>
          {msg && <p className={`text-sm ${msg.error ? "text-red-400" : "text-emerald-300"}`}>{msg.text}</p>}
          <Button variant="primary" disabled={busy} className="mt-2 py-2">
            {busy ? "Please wait…" : mode === "signin" ? "Sign in" : "Create account"}
          </Button>
        </form>
        <button
          className="mt-4 w-full text-center text-sm text-muted hover:text-white"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setMsg(null);
          }}
        >
          {mode === "signin" ? "New to the team? Create an account" : "Already have an account? Sign in"}
        </button>
        <p className="mt-4 text-center text-xs text-muted">New accounts start as students. A mentor assigns captain and mentor roles.</p>
      </Card>
    </div>
  );
}
