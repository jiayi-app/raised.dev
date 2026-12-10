import { useState } from "react";
import { createFileRoute, Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { SiteHeader } from "@/components/site-header";
import { AdminImport } from "@/components/dashboard/admin-import";
import { DataSources } from "@/components/dashboard/data-sources";
import { ApiKeys } from "@/components/dashboard/api-keys";
import { Playground } from "@/components/dashboard/playground";
import { Usage } from "@/components/dashboard/usage";
import { apiKeysQuery, filterOptionsQuery, importStatusQuery, isAdminQuery, usageQuery } from "@/lib/backed/queries";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard | Backed" },
      { name: "description", content: "Manage your Backed API keys, see your usage and try requests." },
      { property: "og:title", content: "Dashboard | Backed" },
      { property: "og:description", content: "Manage your Backed API keys, see your usage and try requests." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(apiKeysQuery),
      context.queryClient.ensureQueryData(usageQuery),
      context.queryClient.ensureQueryData(filterOptionsQuery),
      context.queryClient.ensureQueryData(isAdminQuery),
      context.queryClient.ensureQueryData(importStatusQuery),
    ]);
  },
  component: Dashboard,
  errorComponent: DashboardError,
  notFoundComponent: () => (
    <div className="p-8 text-center">
      <p>This page does not exist.</p>
      <Link to="/dashboard" className="text-primary hover:underline">
        Back to the dashboard
      </Link>
    </div>
  ),
});

function DashboardError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  console.error(error);
  return (
    <div className="min-h-screen bg-console">
      <SiteHeader />
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <h1 className="text-subtitle">The dashboard did not load</h1>
        <p className="mt-1 text-muted-foreground">Something went wrong while loading your keys.</p>
        <Button
          className="mt-4"
          onClick={() => {
            void router.invalidate();
            reset();
          }}
        >
          Try again
        </Button>
      </div>
    </div>
  );
}

function Dashboard() {
  const { user } = Route.useRouteContext();
  const { data: isAdmin } = useSuspenseQuery(isAdminQuery);
  // The pasted key stays in memory only; it is never saved.
  const [playgroundKey, setPlaygroundKey] = useState("");

  return (
    <div className="min-h-screen bg-console">
      <SiteHeader />
      <main className="mx-auto grid max-w-5xl grid-cols-1 gap-4 px-4 py-6">
        <div className="min-w-0">
          <h1 className="text-title">Dashboard</h1>
          <p className="truncate text-muted-foreground">{user.email}</p>
        </div>
        <ApiKeys />
        <Usage />
        <Playground apiKey={playgroundKey} onApiKeyChange={setPlaygroundKey} />
        {isAdmin ? <DataSources /> : null}
        {isAdmin ? <AdminImport /> : null}
      </main>
    </div>
  );
}
