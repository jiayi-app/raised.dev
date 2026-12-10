import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Reads founders and links from YC company pages, 100 companies per run; called by the managed schedule only.
export const Route = createFileRoute("/api/public/jobs/enrich-yc")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { runImportJob } = await import("@/lib/backed/importers.server");
        return runImportJob(request, "yc_enrich");
      },
    },
  },
});
