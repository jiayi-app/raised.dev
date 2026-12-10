import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SiteHeader } from "@/components/site-header";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: "signup" } =>
    s["mode"] === "signup" ? { mode: "signup" } : {},
  head: () => ({
    meta: [
      { title: "Log in or sign up | Backed" },
      { name: "description", content: "Sign up for Backed and get an API key for VC-backed startup data." },
      { property: "og:title", content: "Log in or sign up | Backed" },
      { property: "og:description", content: "Sign up for Backed and get an API key for VC-backed startup data." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const { mode } = Route.useSearch();
  const isSignup = mode === "signup";
  const navigate = useNavigate();
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (user) void navigate({ to: "/dashboard", replace: true });
  }, [user, navigate]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    if (isSignup) {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (signUpError) setError(signUpError.message);
      else if (data.session) void navigate({ to: "/dashboard", replace: true });
      else setNotice("Check your email to confirm your account, then log in.");
    } else {
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) setError(signInError.message);
      else void navigate({ to: "/dashboard", replace: true });
    }
    setBusy(false);
  }

  return (
    <div className="min-h-screen bg-console">
      <SiteHeader />
      <main className="mx-auto w-full max-w-sm px-4 py-12 sm:py-20">
        <div className="rounded-lg border border-border bg-background p-5">
          <h1 className="text-title">{isSignup ? "Create your account" : "Log in"}</h1>
          <p className="mt-1 text-muted-foreground">
            {isSignup ? "Sign up to create your first API key." : "Welcome back. Log in to manage your keys."}
          </p>
          <form onSubmit={submit} className="mt-5 grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {isSignup ? <p className="text-caption text-muted-foreground">At least 8 characters.</p> : null}
            </div>
            {error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : null}
            {notice ? <p className="text-foreground">{notice}</p> : null}
            <Button type="submit" disabled={busy} className="mt-1">
              {busy ? "Please wait" : isSignup ? "Sign up" : "Log in"}
            </Button>
          </form>
        </div>
        <p className="mt-4 text-center text-muted-foreground">
          {isSignup ? "Already have an account? " : "New to Backed? "}
          {isSignup ? (
            <Link to="/auth" className="text-primary hover:underline">
              Log in
            </Link>
          ) : (
            <Link to="/auth" search={{ mode: "signup" }} className="text-primary hover:underline">
              Sign up
            </Link>
          )}
        </p>
      </main>
    </div>
  );
}
