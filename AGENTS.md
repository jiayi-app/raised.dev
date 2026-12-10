<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `get_connector_setup_url` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Backed project rules

- **Public API lives in a server route, not an edge function.** `src/routes/api/public/v1/$.ts` delegates to `src/lib/backed/api.server.ts`. Why: this stack does not deploy new edge functions.
- **API logic runs in SQL functions callable only by the service role** (`api_authenticate`, `api_list_companies`, `api_get_company`, `api_filters`, `api_stats`). Why: one round trip per step, and `companies` has RLS with no policies so clients can never read it directly.
- **Never store or return an API key after creation.** Only `key_hash` (SHA-256) and `last4` are saved; `key_hash` is not granted to `authenticated`. Key writes go through `src/lib/backed.functions.ts`, never the browser client.
- **Limits and page sizes come from `src/lib/backed/limits.ts`.** Why: the API, the dashboard and the docs must state the same numbers.
- **Company writes go through `upsert_companies` (YC, by slug) or `merge_portfolio` (CSV, by website domain).** Both merge `investors` instead of replacing it. Why: the daily YC import must not erase investors added by CSV.
- **The YC importer is `/api/public/jobs/import-yc`**, authenticated with `authenticateCronRequest` and run by the managed schedule `import-yc-daily`. Change the schedule with the schedule tools, not SQL.
- **Query validation for `/v1/companies` is `parseCompanyQuery` in `src/lib/backed/query.ts`**; add a filter there, in `api_list_companies`, and in the docs `FILTERS` list together.
- **Docs and landing examples come from `src/lib/backed/examples.ts`**, captured from real API responses. Why: no invented data on public pages.
- **Type sizes use the `text-landing`, `text-title`, `text-subtitle`, `text-body`, `text-caption` tokens.** Do not pass them through `cn()` together with a text color class: tailwind-merge treats both as colors and drops one. Buttons and inputs inherit the 13px body size.
- **Admin role is in `user_roles` and checked with `has_role` on the server** before any admin client is created.
