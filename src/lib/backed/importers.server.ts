import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mapYcCompany, type CompanyRow } from "./normalize";
import {
  formDUrl,
  parseA16zList,
  parseFormD,
  parseFormDSearch,
  parseSpeedrunDetail,
  parseSpeedrunList,
  type SourceRow,
} from "./parsers";
import {
  A16Z_INVESTOR,
  A16Z_URL,
  FORM_D_FUND_GROUP,
  SPEEDRUN_INVESTOR,
  SPEEDRUN_URL,
  type ImportSource,
} from "./sources";

export const YC_DATASET_URL = "https://yc-oss.github.io/api/companies/all.json";
// The SEC asks every client to identify itself and to stay under 10 requests per second.
const SEC_USER_AGENT = "Backed hello@opikey.ai";
const SEC_MIN_INTERVAL_MS = 140; // at most about 7 requests per second
const WEB_USER_AGENT = "Mozilla/5.0 (compatible; Backed/1.0; hello@opikey.ai)";
const FORM_D_WINDOW_DAYS = 90;
const SPEEDRUN_DETAILS_PER_RUN = 120;

export type ImportResult = { inserted: number; updated: number; note?: string };
export type ImportOptions = { budgetMs?: number };
export type ImportOutcome = ImportResult & { ok: boolean; source: ImportSource; error?: string };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Spaces out request starts so a remote host never sees more than one per interval. */
function createLimiter(intervalMs: number): () => Promise<void> {
  let next = 0;
  return async () => {
    const now = Date.now();
    const at = Math.max(now, next);
    next = at + intervalMs;
    if (at > now) await sleep(at - now);
  };
}

/** Runs at most `size` calls at a time: the runtime allows 6 outbound requests per invocation. */
async function inChunks<T, R>(items: T[], fn: (item: T) => Promise<R>, size = 5): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  }
  return out;
}

function get(url: string, userAgent: string, accept = "*/*"): Promise<Response> {
  return fetch(url, { headers: { "user-agent": userAgent, accept }, signal: AbortSignal.timeout(20_000) });
}

type Counts = { inserted: number; updated: number };
const asCounts = (value: unknown): Counts => {
  const v = (value ?? {}) as Partial<Counts>;
  return { inserted: Number(v.inserted ?? 0), updated: Number(v.updated ?? 0) };
};

// --- Y Combinator -------------------------------------------------------------------

async function importYc(): Promise<ImportResult> {
  const response = await get(YC_DATASET_URL, WEB_USER_AGENT, "application/json");
  if (!response.ok) throw new Error(`The YC dataset answered ${response.status}`);
  const raw: unknown = await response.json();
  if (!Array.isArray(raw)) throw new Error("The YC dataset is not a list");

  const bySlug = new Map<string, CompanyRow>();
  for (const item of raw) {
    const row = mapYcCompany(item);
    if (row) bySlug.set(row.slug, row);
  }
  const rows = [...bySlug.values()];
  const batches: CompanyRow[][] = [];
  for (let i = 0; i < rows.length; i += 500) batches.push(rows.slice(i, i + 500));

  const total: Counts = { inserted: 0, updated: 0 };
  const results = await inChunks(
    batches,
    async (batch) => await supabaseAdmin.rpc("import_yc_companies", { p_rows: batch }),
    4,
  );
  for (const { data, error } of results) {
    if (error) throw new Error(`Saving YC companies failed: ${error.message}`);
    const counts = asCounts(data);
    total.inserted += counts.inserted;
    total.updated += counts.updated;
  }
  return { ...total, note: `${rows.length} companies in the dataset` };
}

// --- Investor lists -------------------------------------------------------------------

async function mergeRows(source: ImportSource, investor: string, rows: SourceRow[]): Promise<Counts> {
  const total: Counts = { inserted: 0, updated: 0 };
  for (let i = 0; i < rows.length; i += 250) {
    const { data, error } = await supabaseAdmin.rpc("merge_source_companies", {
      p_source: source,
      p_investor: investor,
      p_rows: rows.slice(i, i + 250),
    });
    if (error) throw new Error(`Saving companies failed: ${error.message}`);
    const counts = asCounts(data);
    total.inserted += counts.inserted;
    total.updated += counts.updated;
  }
  return total;
}

async function importA16z(): Promise<ImportResult> {
  const response = await get(A16Z_URL, WEB_USER_AGENT, "text/html");
  if (!response.ok) throw new Error(`The a16z investment list answered ${response.status}`);
  const names = parseA16zList(await response.text());
  if (names.length < 100) {
    throw new Error(`Only ${names.length} company names found on the a16z investment list; the page may have changed`);
  }
  const counts = await mergeRows(
    "a16z",
    A16Z_INVESTOR,
    names.map((name) => ({ name, source_url: A16Z_URL })),
  );
  return { ...counts, note: `${names.length} names on the list` };
}

async function importSpeedrun(): Promise<ImportResult> {
  const wait = createLimiter(200);
  const page = async (url: string): Promise<string> => {
    await wait();
    const response = await get(url, WEB_USER_AGENT, "text/html");
    if (!response.ok) throw new Error(`The speedrun page answered ${response.status}`);
    return response.text();
  };

  const first = parseSpeedrunList(await page(SPEEDRUN_URL));
  if (!first) throw new Error("No company data found in the speedrun page; it may have changed");
  const bySlug = new Map(first.companies.map((c) => [c.slug, c.row]));
  for (const cohort of first.cohorts) {
    const list = parseSpeedrunList(await page(`${SPEEDRUN_URL}?cohort=${encodeURIComponent(cohort)}`));
    for (const company of list?.companies ?? []) bySlug.set(company.slug, company.row);
  }
  if (bySlug.size === 0) throw new Error("The speedrun page lists no companies");

  // Companies saved on an earlier run already have their website; only new ones need their own page.
  const { data: knownRows, error: knownError } = await supabaseAdmin
    .from("companies")
    .select("investor_sources")
    .contains("sources", ["a16z_speedrun"])
    .limit(5000);
  if (knownError) throw new Error(`Reading saved speedrun companies failed: ${knownError.message}`);
  const known = new Set(
    knownRows.map((row) => (row.investor_sources as Record<string, unknown> | null)?.[SPEEDRUN_INVESTOR]),
  );

  const rows: SourceRow[] = [];
  const fresh: SourceRow[] = [];
  for (const row of bySlug.values()) (known.has(row.source_url) ? rows : fresh).push(row);

  let deferred = Math.max(0, fresh.length - SPEEDRUN_DETAILS_PER_RUN);
  const detailed = await inChunks(
    fresh.slice(0, SPEEDRUN_DETAILS_PER_RUN),
    async (row): Promise<SourceRow | null> => {
      try {
        const detail = parseSpeedrunDetail(await page(row.source_url));
        return detail ? { ...row, ...detail } : null;
      } catch {
        return null;
      }
    },
    4,
  );
  for (const row of detailed) {
    if (row) rows.push(row);
    else deferred++;
  }

  const counts = await mergeRows("a16z_speedrun", SPEEDRUN_INVESTOR, rows);
  const note = `${bySlug.size} companies listed${deferred > 0 ? `, ${deferred} left for the next run` : ""}`;
  return { ...counts, note };
}

// --- SEC Form D -----------------------------------------------------------------------

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

type Claimed = { accession: string; cik: string; form: string; filed_date: string };
type FilingOutcome = {
  accession: string;
  outcome: "company" | "fund" | "error" | "retry";
  error?: string;
  cik?: string;
  name?: string;
  state?: string | null;
  industry_group?: string | null;
  amount_offered?: number | null;
  amount_sold?: number | null;
  date_of_first_sale?: string | null;
  filed_date?: string;
  sec_url?: string;
  form?: string;
  stop?: boolean;
};

async function importFormD(options: ImportOptions): Promise<ImportResult> {
  const started = Date.now();
  const budget = Math.min(Math.max(options.budgetMs ?? 40_000, 5_000), 55_000);
  const deadline = started + budget;
  const wait = createLimiter(SEC_MIN_INTERVAL_MS);
  const sec = async (url: string, accept: string): Promise<Response> => {
    await wait();
    return get(url, SEC_USER_AGENT, accept);
  };

  // 1. List the Form D filings of every day in the window that is not fully listed yet.
  const today = new Date();
  const todayIso = isoDay(today);
  const days: string[] = [];
  for (let back = FORM_D_WINDOW_DAYS; back >= 0; back--) {
    days.push(isoDay(new Date(today.getTime() - back * 86_400_000)));
  }
  const settledBefore = isoDay(new Date(today.getTime() - 2 * 86_400_000));
  const { data: finalDays, error: daysError } = await supabaseAdmin
    .from("form_d_days")
    .select("day")
    .eq("final", true)
    .gte("day", days[0] ?? todayIso);
  if (daysError) throw new Error(`Reading listed days failed: ${daysError.message}`);
  const done = new Set(finalDays.map((d) => d.day));

  let listedDays = 0;
  let daysLeft = 0;
  for (const day of days) {
    if (done.has(day)) continue;
    if (Date.now() > started + budget * 0.6) {
      daysLeft++;
      continue;
    }
    const filings = new Map<string, { accession: string; cik: string; issuer_name: string | null; form: string; filed_date: string }>();
    for (let from = 0; from < 10_000; from += 100) {
      const response = await sec(
        `https://efts.sec.gov/LATEST/search-index?q=&forms=D&dateRange=custom&startdt=${day}&enddt=${day}&from=${from}`,
        "application/json",
      );
      if (!response.ok) throw new Error(`SEC search answered ${response.status} for ${day}`);
      const pageData = parseFormDSearch(await response.json());
      for (const filing of pageData.filings) filings.set(filing.accession, filing);
      if (pageData.filings.length === 0 || from + 100 >= pageData.total) break;
    }
    const rows = [...filings.values()];
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabaseAdmin
        .from("form_d_filings")
        .upsert(rows.slice(i, i + 500), { onConflict: "accession", ignoreDuplicates: true });
      if (error) throw new Error(`Saving the filing list failed: ${error.message}`);
    }
    const { error: dayError } = await supabaseAdmin.from("form_d_days").upsert({
      day,
      listed_at: new Date().toISOString(),
      filings: rows.length,
      final: day <= settledBefore,
    });
    if (dayError) throw new Error(`Saving the listed day failed: ${dayError.message}`);
    listedDays++;
  }

  // 2. Read waiting filings until the time budget is used up; the rest stays for the next run.
  const total: Counts = { inserted: 0, updated: 0 };
  let funds = 0;
  let stopped: string | null = null;

  const readFiling = async (filing: Claimed): Promise<FilingOutcome> => {
    const base = { accession: filing.accession };
    try {
      const response = await sec(formDUrl(filing.cik, filing.accession, false), "application/xml");
      const body = await response.text();
      if (response.status === 429 || response.status >= 500 || (response.status === 403 && /rate|threshold/i.test(body))) {
        return { ...base, outcome: "retry", error: `SEC answered ${response.status}`, stop: true };
      }
      if (!response.ok) return { ...base, outcome: "error", error: `Filing document answered ${response.status}` };
      const parsed = parseFormD(body);
      if (!parsed) return { ...base, outcome: "error", error: "Filing document could not be read" };
      if (parsed.industryGroup === FORM_D_FUND_GROUP) return { ...base, outcome: "fund" };
      return {
        ...base,
        outcome: "company",
        cik: parsed.cik,
        name: parsed.name,
        state: parsed.state,
        industry_group: parsed.industryGroup,
        amount_offered: parsed.amountOffered,
        amount_sold: parsed.amountSold,
        date_of_first_sale: parsed.dateOfFirstSale,
        filed_date: filing.filed_date,
        sec_url: formDUrl(parsed.cik, filing.accession),
        form: filing.form,
      };
    } catch (error) {
      return { ...base, outcome: "retry", error: error instanceof Error ? error.message : "Request failed" };
    }
  };

  while (Date.now() < deadline - 4_000) {
    const { data: claimed, error: claimError } = await supabaseAdmin.rpc("form_d_claim", { p_limit: 20 });
    if (claimError) throw new Error(`Claiming filings failed: ${claimError.message}`);
    if (!claimed || claimed.length === 0) break;
    const outcomes = await inChunks(claimed as Claimed[], readFiling, 5);
    const { data, error } = await supabaseAdmin.rpc("form_d_apply", {
      p_rows: outcomes.map(({ stop: _stop, ...row }) => row),
    });
    if (error) throw new Error(`Saving filings failed: ${error.message}`);
    const counts = asCounts(data);
    total.inserted += counts.inserted;
    total.updated += counts.updated;
    funds += Number((data as { funds?: number } | null)?.funds ?? 0);
    const blocked = outcomes.find((o) => o.stop);
    if (blocked) {
      stopped = blocked.error ?? "SEC asked us to slow down";
      break;
    }
  }

  const { count: pending } = await supabaseAdmin
    .from("form_d_filings")
    .select("accession", { count: "exact", head: true })
    .in("status", ["pending", "processing"]);
  const parts = [
    `${listedDays} days listed`,
    `${funds} funds left out`,
    `${pending ?? 0} filings waiting${daysLeft > 0 ? ` and ${daysLeft} days still to list` : ""}`,
  ];
  if (stopped) parts.push(`stopped early: ${stopped}`);
  return { ...total, note: parts.join(", ") };
}

// --- Runner ---------------------------------------------------------------------------

const IMPORTERS: Record<ImportSource, (options: ImportOptions) => Promise<ImportResult>> = {
  yc: importYc,
  a16z: importA16z,
  a16z_speedrun: importSpeedrun,
  sec_form_d: importFormD,
};

/** Runs one importer and records the run in import_runs, including a failure. Never throws. */
export async function runImport(source: ImportSource, options: ImportOptions = {}): Promise<ImportOutcome> {
  // A run that never reported back (the server stopped mid-way) is closed so it does not look like it is still going.
  await supabaseAdmin
    .from("import_runs")
    .update({ finished_at: new Date().toISOString(), error: "Interrupted before finishing" })
    .eq("source", source)
    .is("finished_at", null)
    .lt("started_at", new Date(Date.now() - 5 * 60_000).toISOString());

  const { data: run, error: startError } = await supabaseAdmin
    .from("import_runs")
    .insert({ source })
    .select("id")
    .single();
  if (startError) {
    console.error("[import]", source, startError.message);
    return { ok: false, source, inserted: 0, updated: 0, error: "Could not record the run" };
  }

  try {
    const result = await IMPORTERS[source](options);
    await supabaseAdmin
      .from("import_runs")
      .update({
        finished_at: new Date().toISOString(),
        rows_inserted: result.inserted,
        rows_updated: result.updated,
        note: result.note ?? null,
      })
      .eq("id", run.id);
    return { ok: true, source, ...result };
  } catch (error) {
    const message = (error instanceof Error ? error.message : "Unknown error").slice(0, 500);
    console.error("[import]", source, message);
    await supabaseAdmin
      .from("import_runs")
      .update({ finished_at: new Date().toISOString(), error: message })
      .eq("id", run.id);
    return { ok: false, source, inserted: 0, updated: 0, error: message };
  }
}

/** Shared body of the scheduled importer routes. The route itself checks the caller first. */
export async function runImportJob(request: Request, source: ImportSource): Promise<Response> {
  let budgetMs: number | undefined;
  try {
    const body = (await request.json()) as { budget_ms?: unknown } | null;
    if (typeof body?.budget_ms === "number") budgetMs = body.budget_ms;
  } catch {
    // no body
  }
  const outcome = await runImport(source, budgetMs === undefined ? {} : { budgetMs });
  return Response.json(outcome, { status: outcome.ok ? 200 : 500 });
}
