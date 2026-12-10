import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Daily importer for Y Combinator companies; called by the managed schedule only.
export const Route = createFileRoute("/api/public/jobs/import-yc")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        try {
          const { importYcCompanies } = await import("@/lib/backed/import.server");
          return Response.json({ success: true, ...(await importYcCompanies()) });
        } catch (error) {
          console.error("[import-yc]", error);
          return Response.json({ success: false, error: "Import failed" }, { status: 500 });
        }
      },
    },
  },
});
