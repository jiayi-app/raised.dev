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
- **Company writes go through SQL merge routines only:** `import_yc_companies` (YC, by slug), `merge_source_companies` (investor lists, by `name_norm` or domain), `form_d_apply` (SEC, by `sec_cik` then `name_norm`), `merge_portfolio` (CSV). All merge `investors`/`sources` and only fill empty fields. Why: no importer may erase another source's data.
- **Importers are server routes `/api/public/jobs/import-<name>`**, each authenticated with `authenticateCronRequest`, run by a managed schedule `import-<name>-daily`, and executed through `runImport` in `src/lib/backed/importers.server.ts`, which records every run in `import_runs`. Change schedules with the schedule tools, not SQL.
- **A new source is added in `src/lib/backed/sources.ts` first** (docs, landing and the admin card read it), then its parser in `parsers.ts` (pure, tested), its importer, route and schedule.
- **Name matching is `normalize_company_name` in SQL, exposed as the generated column `companies.name_norm`.** Do not reimplement it in TypeScript. Why: one definition for old and new rows.
- **Long imports are resumable, not long-running.** Form D lists filings into `form_d_filings` and each run claims and reads what fits its time budget. Why: one server invocation is short and allows 6 outbound requests at a time.
- **SEC requests use the declared User-Agent and the shared limiter** in `importers.server.ts`. Why: SEC blocks clients that do not identify themselves or exceed its rate limit.
- **Sources that do not state a status insert `Unknown`.** Why: only store what the source says.
- **Query validation for `/v1/companies` is `parseCompanyQuery` in `src/lib/backed/query.ts`**; add a filter there, in `api_list_companies`, and in the docs `FILTERS` list together.
- **Docs and landing examples come from `src/lib/backed/examples.ts`**, captured from real API responses. Why: no invented data on public pages.
- **Type sizes use the `text-landing`, `text-title`, `text-subtitle`, `text-body`, `text-caption` tokens.** Do not pass them through `cn()` together with a text color class: tailwind-merge treats both as colors and drops one. Buttons and inputs inherit the 13px body size.
- **Admin role is in `user_roles` and checked with `has_role` on the server** before any admin client is created.
- **YC companies are identified by `companies.yc_id`, not by slug.** `import_yc_companies` renames the slug when YC does, and `remove_stale_yc` deletes YC-only rows the dataset dropped (skipped when more than about 1% would go). Why: YC renames slugs, which otherwise leaves duplicates.
- **YC list flags come from `YC_LISTS` in `sources.ts` through `apply_yc_flags`.** An empty or unreachable list leaves its flag untouched (null), never false. Why: an empty list says nothing about a company.
- **YC page enrichment is `enrichYc` behind `/api/public/jobs/enrich-yc` (schedule `enrich-yc`), saved with `enrich_yc_apply`.** One run at a time, requests spaced by the YC page limiter, results saved every 10 companies; `enrich_checked_at` orders the queue and `enriched_at` marks success. Why: a run can be cut short, and the request rate must hold when runs overlap.
- **`company_json` builds the response with `row_to_json` over a column list.** Add new fields there. Why: `json_build_object` stops at 100 arguments.
- **List endpoints share `readPaging` in `query.ts`;** `/v1/founders` is validated by `parseFoundersQuery` and served by `api_list_founders`.
