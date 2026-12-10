import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mapYcCompany, type CompanyRow } from "./normalize";

export const YC_DATASET_URL = "https://yc-oss.github.io/api/companies/all.json";
const BATCH_SIZE = 500;
const PARALLEL = 4;

/** Downloads the public YC dataset and upserts it by slug, 500 companies at a time. */
export async function importYcCompanies(): Promise<{ fetched: number; changed: number }> {
  const response = await fetch(YC_DATASET_URL, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`YC dataset answered ${response.status}`);
  const raw: unknown = await response.json();
  if (!Array.isArray(raw)) throw new Error("YC dataset is not a list");

  const bySlug = new Map<string, CompanyRow>();
  for (const item of raw) {
    const row = mapYcCompany(item);
    if (row) bySlug.set(row.slug, row);
  }
  const rows = [...bySlug.values()];
  const batches: CompanyRow[][] = [];
  for (let i = 0; i < rows.length; i += BATCH_SIZE) batches.push(rows.slice(i, i + BATCH_SIZE));

  let changed = 0;
  for (let i = 0; i < batches.length; i += PARALLEL) {
    const results = await Promise.all(
      batches.slice(i, i + PARALLEL).map((batch) => supabaseAdmin.rpc("upsert_companies", { p_rows: batch })),
    );
    for (const { data, error } of results) {
      if (error) throw new Error(`Upsert failed: ${error.message}`);
      changed += data ?? 0;
    }
  }
  return { fetched: rows.length, changed };
}
