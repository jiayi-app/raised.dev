import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export function SiteHeader() {
  const { user, ready } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    void navigate({ to: "/auth", replace: true });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-12 max-w-5xl items-center justify-between gap-3 px-4">
        <Link to="/" className="text-subtitle font-semibold tracking-tight text-foreground">
          Backed
        </Link>
        <nav className="flex min-w-0 items-center gap-1 sm:gap-2">
          <Link
            to="/docs"
            className="rounded-md px-2 py-1 text-muted-foreground transition-colors hover:text-foreground"
            activeProps={{ className: "text-foreground" }}
          >
            Docs
          </Link>
          {ready && user ? (
            <>
              <Link
                to="/dashboard"
                className="rounded-md px-2 py-1 text-muted-foreground transition-colors hover:text-foreground"
                activeProps={{ className: "text-foreground" }}
              >
                Dashboard
              </Link>
              <Button variant="outline" size="sm" onClick={signOut}>
                Sign out
              </Button>
            </>
          ) : (
            <>
              <Link
                to="/auth"
                className="rounded-md px-2 py-1 text-muted-foreground transition-colors hover:text-foreground"
              >
                Log in
              </Link>
              <Button asChild size="sm">
                <Link to="/auth" search={{ mode: "signup" }}>
                  Get API key
                </Link>
              </Button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-border bg-background">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-caption text-muted-foreground">
        <span>Backed. An API for VC-funded startups.</span>
        <span className="flex gap-4">
          <Link to="/docs" className="hover:text-foreground">
            Docs
          </Link>
          <Link to="/dashboard" className="hover:text-foreground">
            Dashboard
          </Link>
        </span>
      </div>
    </footer>
  );
}
