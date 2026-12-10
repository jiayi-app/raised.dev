import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { generateApiKey, sha256Hex } from "./backed/keys";
import { MAX_ACTIVE_KEYS } from "./backed/limits";
import { parsePortfolioCsv } from "./backed/normalize";
import type { ImportSource } from "./backed/sources";

export type FilterValue = { value: string; count: number };
export type FilterOptions = Record<
  "investor" | "source" | "batch" | "industry" | "country" | "hq_state" | "status" | "stage",
  FilterValue[]
>;

const EMPTY_FILTERS: FilterOptions = {
  investor: [],
  source: [],
  batch: [],
  industry: [],
  country: [],
  hq_state: [],
  status: [],
  stage: [],
};

export type SourceCounts = { total: number; yc: number; a16z: number; a16z_speedrun: number; sec_recent: number };

/** Live company counts per source for the landing page. Null when they cannot be read. */
export const getCompanyCounts = createServerFn({ method: "GET" }).handler(async (): Promise<SourceCounts | null> => {
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) return null;
  const client = createClient<Database>(url, key, {
    auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
        headers.set("apikey", key);
        return fetch(input, { ...init, headers });
      },
    },
  });
  const { data, error } = await client.rpc("public_source_counts");
  if (error || !data) {
    console.error("[company-counts]", error?.message);
    return null;
  }
  const counts = data as unknown as Partial<SourceCounts>;
  return {
    total: Number(counts.total ?? 0),
    yc: Number(counts.yc ?? 0),
    a16z: Number(counts.a16z ?? 0),
    a16z_speedrun: Number(counts.a16z_speedrun ?? 0),
    sec_recent: Number(counts.sec_recent ?? 0),
  };
});

export type CreateKeyResult =
  | { ok: true; key: string; name: string; last4: string }
  | { ok: false; error: string };

/** Creates a key for the signed-in user. Only its SHA-256 hash is stored; the key is returned once. */
export const createApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ name: z.string().trim().max(60).optional() }).parse(d))
  .handler(async ({ data, context }): Promise<CreateKeyResult> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { count, error: countError } = await supabaseAdmin
      .from("api_keys")
      .select("id", { count: "exact", head: true })
      .eq("user_id", context.userId)
      .is("revoked_at", null);
    if (countError) throw new Error("Could not create the key");
    if ((count ?? 0) >= MAX_ACTIVE_KEYS) {
      return { ok: false, error: `You can have up to ${MAX_ACTIVE_KEYS} active keys. Revoke one first.` };
    }
    const key = generateApiKey();
    const name = data.name || "Untitled key";
    const last4 = key.slice(-4);
    const { error } = await supabaseAdmin
      .from("api_keys")
      .insert({ user_id: context.userId, name, key_hash: await sha256Hex(key), last4 });
    if (error) throw new Error("Could not create the key");
    return { ok: true, key, name, last4 };
  });

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<{ ok: boolean }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin
      .from("api_keys")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .is("revoked_at", null)
      .select("id");
    if (error) throw new Error("Could not revoke the key");
    return { ok: rows.length > 0 };
  });

/** The same values GET /v1/filters returns, for the playground dropdowns of a signed-in user. */
export const getFilterOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<FilterOptions> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("api_filters");
    if (error || !data) {
      console.error("[filters]", error?.message);
      return EMPTY_FILTERS;
    }
    return { ...EMPTY_FILTERS, ...(data as unknown as Partial<FilterOptions>) };
  });

export type CsvImportResult =
  | { ok: true; merged: number; inserted: number; skipped: { line: number; reason: string }[] }
  | { ok: false; error: string };

/** Admin only: merges an investor portfolio CSV into companies, matching existing ones by website domain. */
export const importPortfolioCsv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ csv: z.string().min(1).max(2_000_000) }).parse(d))
  .handler(async ({ data, context }): Promise<CsvImportResult> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || isAdmin !== true) return { ok: false, error: "Only admins can import companies." };

    const parsed = parsePortfolioCsv(data.csv);
    if (parsed.error) return { ok: false, error: parsed.error };
    if (parsed.rows.length === 0) return { ok: false, error: "No valid rows found in the file." };
    if (parsed.rows.length > 5000) return { ok: false, error: "Upload at most 5,000 rows at a time." };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let merged = 0;
    let inserted = 0;
    for (let i = 0; i < parsed.rows.length; i += 500) {
      const { data: result, error } = await supabaseAdmin.rpc("merge_portfolio", {
        p_rows: parsed.rows.slice(i, i + 500),
      });
      if (error) {
        console.error("[csv-import]", error.message);
        return { ok: false, error: "The import failed part way. Fix the file and upload it again." };
      }
      const counts = result as unknown as { merged: number; inserted: number };
      merged += counts.merged;
      inserted += counts.inserted;
    }
    return { ok: true, merged, inserted, skipped: parsed.skipped.slice(0, 50) };
  });

export type ImportRunStatus = {
  source: ImportSource;
  started_at: string | null;
  finished_at: string | null;
  rows_inserted: number;
  rows_updated: number;
  error: string | null;
  note: string | null;
};

/** How complete the Y Combinator data is: stored companies against the dataset's own count, and enrichment progress. */
export type YcCompleteness = {
  stored: number;
  dataset_total: number | null;
  enriched: number;
  failed: number;
};

export type ImportStatus = { runs: ImportRunStatus[]; yc: YcCompleteness | null };

const SOURCE_IDS = ["yc", "yc_enrich", "a16z", "a16z_speedrun", "sec_form_d"] as const satisfies readonly ImportSource[];

/** Admin only: the most recent run of each importer, and how complete the YC data is. */
export const getImportStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<ImportStatus> => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (isAdmin !== true) return { runs: [], yc: null };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: progressData }, { data: lastYc }] = await Promise.all([
      supabaseAdmin.rpc("enrich_yc_progress"),
      supabaseAdmin
        .from("import_runs")
        .select("details")
        .eq("source", "yc")
        .not("details", "is", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    const progress = (progressData ?? {}) as { total?: number; enriched?: number; failed?: number };
    const datasetTotal = (lastYc?.details as { dataset_total?: unknown } | null)?.dataset_total;
    const yc: YcCompleteness = {
      stored: Number(progress.total ?? 0),
      dataset_total: typeof datasetTotal === "number" ? datasetTotal : null,
      enriched: Number(progress.enriched ?? 0),
      failed: Number(progress.failed ?? 0),
    };

    const runs = await Promise.all(
      SOURCE_IDS.map(async (source): Promise<ImportRunStatus> => {
        const { data } = await supabaseAdmin
          .from("import_runs")
          .select("started_at, finished_at, rows_inserted, rows_updated, error, note")
          .eq("source", source)
          .order("started_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        return {
          source,
          started_at: data?.started_at ?? null,
          finished_at: data?.finished_at ?? null,
          rows_inserted: data?.rows_inserted ?? 0,
          rows_updated: data?.rows_updated ?? 0,
          error: data?.error ?? null,
          note: data?.note ?? null,
        };
      }),
    );
    return { runs, yc };
  });

export type RunImportResult = { ok: boolean; error?: string };

/** Admin only: runs one importer now. Long imports do part of the work and continue on the next run. */
export const runImportNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ source: z.enum(SOURCE_IDS) }).parse(d))
  .handler(async ({ data, context }): Promise<RunImportResult> => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError || isAdmin !== true) return { ok: false, error: "Only admins can run importers." };
    const { runImport } = await import("./backed/importers.server");
    const outcome = await runImport(data.source, { budgetMs: 25_000 });
    return outcome.ok ? { ok: true } : { ok: false, error: outcome.error ?? "The import failed." };
  });
