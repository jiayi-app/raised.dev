import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { mapYcCompany, type CompanyRow } from "./normalize";
import {
  formDUrl,
  parseA16zList,
  parseFormD,
  parseFormDSearch,
  parseSpeedrunDetail,
  parseSpeedrunList,
  parseYcCompanyPage,
  type SourceRow,
} from "./parsers";
import {
  A16Z_INVESTOR,
  A16Z_URL,
  FORM_D_FUND_GROUP,
  SPEEDRUN_INVESTOR,
  SPEEDRUN_URL,
  YC_API_URL,
  YC_LISTS,
  type ImportSource,
} from "./sources";

export const YC_DATASET_URL = `${YC_API_URL}/companies/all.json`;
// The SEC asks every client to identify itself and to stay under 10 requests per second.
const SEC_USER_AGENT = "Backed hello@opikey.ai";
const SEC_MIN_INTERVAL_MS = 140; // at most about 7 requests per second
const WEB_USER_AGENT = "Mozilla/5.0 (compatible; Backed/1.0; hello@opikey.ai)";
const FORM_D_WINDOW_DAYS = 90;
const SPEEDRUN_DETAILS_PER_RUN = 120;
// YC company pages: a browser-like User-Agent, at most 2 requests per second, 100 companies per run.
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const YC_PAGE_MIN_INTERVAL_MS = 500;
const ENRICH_PER_RUN = 100;
const ENRICH_REFRESH_DAYS = 7;

type Details = Record<string, string | number | null | Record<string, string | number | null>>;
export type ImportResult = { inserted: number; updated: number; note?: string; details?: Details };
export type ImportOptions = { budgetMs?: number; slugs?: string[] };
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

  // Companies the dataset no longer lists (and that came only from YC) are removed, so the stored set matches it.
  const { data: staleData, error: staleError } = await supabaseAdmin.rpc("remove_stale_yc", {
    p_slugs: rows.map((row) => row.slug),
  });
  if (staleError) throw new Error(`Removing companies YC no longer lists failed: ${staleError.message}`);
  const stale = (staleData ?? {}) as { deleted?: number; kept?: number; skipped?: boolean };

  // The dataset's own count, to compare with what is stored.
  let datasetTotal: number | null = null;
  try {
    const meta = await get(`${YC_API_URL}/meta.json`, WEB_USER_AGENT, "application/json");
    if (meta.ok) {
      const body = (await meta.json()) as { companies?: { all?: { count?: unknown } } } | null;
      const count = body?.companies?.all?.count;
      if (typeof count === "number") datasetTotal = count;
    }
  } catch {
    // The count is only shown for comparison; the import itself is complete without it.
  }

  // Extra lists become flags. An empty or unreachable list says nothing, so its flag is left alone.
  const flags: Record<string, string[]> = {};
  const lists: Record<string, number | null> = {};
  for (const list of YC_LISTS) {
    try {
      const res = await get(`${YC_API_URL}/companies/${list.file}.json`, WEB_USER_AGENT, "application/json");
      const items: unknown = res.ok ? await res.json() : null;
      if (!Array.isArray(items)) {
        lists[list.flag] = null;
        continue;
      }
      const slugs = items
        .map((item) => (item as { slug?: unknown } | null)?.slug)
        .filter((slug): slug is string => typeof slug === "string");
      lists[list.flag] = slugs.length;
      if (slugs.length > 0) flags[list.flag] = slugs;
    } catch {
      lists[list.flag] = null;
    }
  }
  const { error: flagError } = await supabaseAdmin.rpc("apply_yc_flags", { p: flags });
  if (flagError) throw new Error(`Saving YC list flags failed: ${flagError.message}`);

  const emptyLists = Object.entries(lists)
    .filter(([, count]) => !count)
    .map(([flag]) => flag);
  const removed = Number(stale.deleted ?? 0);
  const kept = Number(stale.kept ?? 0);
  const note =
    `${rows.length} companies in the dataset` +
    (removed > 0 ? `; ${removed} no longer listed by YC removed` : "") +
    (kept > 0
      ? `; ${kept} no longer listed by YC kept${stale.skipped ? " (too many to remove safely)" : " (also in other sources)"}`
      : "") +
    (emptyLists.length > 0 ? `; lists with no companies, flags left empty: ${emptyLists.join(", ")}` : "");
  return { ...total, note, details: { dataset_total: datasetTotal ?? rows.length, removed, lists } };
}

// --- YC company pages (founders and links) --------------------------------------------

type EnrichOutcome = { slug: string; ok: boolean; error?: string; stop?: boolean } & Partial<
  Omit<NonNullable<ReturnType<typeof parseYcCompanyPage>>, "slug">
>;

async function enrichYc(options: ImportOptions): Promise<ImportResult> {
  const started = Date.now();
  const deadline = started + Math.min(Math.max(options.budgetMs ?? 56_000, 5_000), 58_000);

  // One run at a time keeps the request rate at 2 per second even when runs overlap.
  const { count: active } = await supabaseAdmin
    .from("import_runs")
    .select("id", { count: "exact", head: true })
    .eq("source", "yc_enrich")
    .is("finished_at", null)
    .gt("started_at", new Date(started - 90_000).toISOString());
  if ((active ?? 0) > 1) return { inserted: 0, updated: 0, note: "Another run is in progress" };

  let query = supabaseAdmin.from("companies").select("slug, yc_url").contains("sources", ["yc"]).not("yc_url", "is", null);
  if (options.slugs && options.slugs.length > 0) {
    query = query.in("slug", options.slugs.slice(0, ENRICH_PER_RUN));
  } else {
    const cutoff = new Date(started - ENRICH_REFRESH_DAYS * 86_400_000).toISOString();
    query = query.or(`enrich_checked_at.is.null,enrich_checked_at.lt."${cutoff}"`);
  }
  const { data: due, error: dueError } = await query
    .order("enrich_checked_at", { ascending: true, nullsFirst: true })
    .order("slug")
    .limit(ENRICH_PER_RUN);
  if (dueError) throw new Error(`Reading companies to enrich failed: ${dueError.message}`);

  const wait = createLimiter(YC_PAGE_MIN_INTERVAL_MS);
  const fetchPage = async (url: string): Promise<{ status: number; html: string }> => {
    await wait();
    const response = await get(url, BROWSER_USER_AGENT, "text/html");
    return { status: response.status, html: response.ok ? await response.text() : "" };
  };
  const readPage = async (row: { slug: string; yc_url: string | null }): Promise<EnrichOutcome> => {
    const url = row.yc_url ?? "";
    let result: { status: number; html: string } | null = null;
    let failure = "Request failed";
    for (let attempt = 0; attempt < 2 && (!result || result.status !== 200); attempt++) {
      try {
        result = await fetchPage(url);
        if (result.status === 404) break;
      } catch (error) {
        result = null;
        failure = error instanceof Error ? error.message : failure;
      }
    }
    if (!result) return { slug: row.slug, ok: false, error: failure };
    if (result.status === 429 || result.status === 403) {
      return { slug: row.slug, ok: false, error: `YC answered ${result.status}`, stop: true };
    }
    if (result.status !== 200) return { slug: row.slug, ok: false, error: `The YC page answered ${result.status}` };
    const page = parseYcCompanyPage(result.html);
    if (!page) return { slug: row.slug, ok: false, error: "No company data found in the page" };
    if (page.slug !== row.slug) return { slug: row.slug, ok: false, error: `The page is for another company (${page.slug})` };
    const { slug: _slug, ...fields } = page;
    return { slug: row.slug, ok: true, ...fields };
  };

  let enriched = 0;
  let failed = 0;
  let stopped: string | null = null;
  const rows = due ?? [];
  // Saved every 10 companies, so a run that is cut short keeps what it has read.
  for (let i = 0; i < rows.length && !stopped; i += 10) {
    if (Date.now() > deadline - 7_000) break;
    const outcomes = await inChunks(rows.slice(i, i + 10), readPage, 2);
    const blocked = outcomes.find((o) => o.stop);
    if (blocked) stopped = blocked.error ?? "YC asked us to slow down";
    const toSave = outcomes.filter((o) => !o.stop).map(({ stop: _stop, ...row }) => row);
    for (const row of toSave) if (!row.ok) console.error("[enrich-yc]", row.slug, row.error);
    if (toSave.length === 0) continue;
    const { data, error } = await supabaseAdmin.rpc("enrich_yc_apply", { p_rows: toSave });
    if (error) throw new Error(`Saving enriched companies failed: ${error.message}`);
    const counts = (data ?? {}) as { enriched?: number; failed?: number };
    enriched += Number(counts.enriched ?? 0);
    failed += Number(counts.failed ?? 0);
  }

  const { data: progressData } = await supabaseAdmin.rpc("enrich_yc_progress");
  const progress = (progressData ?? {}) as { total?: number; enriched?: number; failed?: number; due?: number };
  const parts = [`${enriched} enriched`, `${failed} failed`, `${Number(progress.due ?? 0)} waiting`];
  if (stopped) parts.push(`stopped early: ${stopped}`);
  return {
    inserted: 0,
    updated: enriched,
    note: parts.join(", "),
    details: {
      total: Number(progress.total ?? 0),
      enriched: Number(progress.enriched ?? 0),
      failed: Number(progress.failed ?? 0),
      due: Number(progress.due ?? 0),
    },
  };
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
  yc_enrich: enrichYc,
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
        details: result.details ?? null,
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
  const options: ImportOptions = {};
  try {
    const body = (await request.json()) as { budget_ms?: unknown; slugs?: unknown } | null;
    if (typeof body?.budget_ms === "number") options.budgetMs = body.budget_ms;
    if (Array.isArray(body?.slugs)) options.slugs = body.slugs.filter((s): s is string => typeof s === "string");
  } catch {
    // no body
  }
  const outcome = await runImport(source, options);
  return Response.json(outcome, { status: outcome.ok ? 200 : 500 });
}
