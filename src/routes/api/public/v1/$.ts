import { createFileRoute } from "@tanstack/react-router";

// The public Backed API. Callers are verified by their API key inside handleV1.
export const Route = createFileRoute("/api/public/v1/$")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { handleV1 } = await import("@/lib/backed/api.server");
        return handleV1(request, params._splat ?? "");
      },
      OPTIONS: async () => (await import("@/lib/backed/api.server")).preflight(),
      POST: async () => (await import("@/lib/backed/api.server")).methodNotAllowed(),
      PUT: async () => (await import("@/lib/backed/api.server")).methodNotAllowed(),
      PATCH: async () => (await import("@/lib/backed/api.server")).methodNotAllowed(),
      DELETE: async () => (await import("@/lib/backed/api.server")).methodNotAllowed(),
    },
  },
});
