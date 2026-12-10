import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Daily importer for a16z speedrun companies; called by the managed schedule only.
export const Route = createFileRoute("/api/public/jobs/import-a16z-speedrun")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { runImportJob } = await import("@/lib/backed/importers.server");
        return runImportJob(request, "a16z_speedrun");
      },
    },
  },
});
