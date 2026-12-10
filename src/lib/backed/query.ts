import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from "./limits";

/** Filters that take one or more comma-separated values. */
export const LIST_FILTERS = [
  "investor",
  "batch",
  "industry",
  "tag",
  "country",
  "location",
  "region",
  "status",
  "stage",
  "source",
  "hq_state",
] as const;

export const SORTS = [
  "name",
  "-name",
  "team_size",
  "-team_size",
  "launched_at",
  "-launched_at",
  "last_raise_date",
  "-last_raise_date",
] as const;

const KNOWN = new Set<string>([
  ...LIST_FILTERS,
  "q",
  "hiring",
  "team_size_min",
  "team_size_max",
  "launched_after",
  "launched_before",
  "raised_after",
  "raised_before",
  "raised_min",
  "raised_max",
  "sort",
  "limit",
  "cursor",
]);

export type CompanyQuery =
  | { ok: true; params: Record<string, string | number | boolean | string[]>; limit: number; offset: number }
  | { ok: false; code: "invalid_parameter" | "unknown_parameter" | "invalid_cursor"; message: string };

export function encodeCursor(offset: number): string {
  return btoa(`o:${offset}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCursor(cursor: string): number | null {
  try {
    const m = /^o:(\d{1,9})$/.exec(atob(cursor.replace(/-/g, "+").replace(/_/g, "/")));
    return m ? Number(m[1]) : null;
  } catch {
    return null;
  }
}

const capitalize = (v: string) => v.charAt(0).toUpperCase() + v.slice(1).toLowerCase();

/** Validates the query string of GET /v1/companies and turns it into the database call's arguments. */
export function parseCompanyQuery(search: URLSearchParams): CompanyQuery {
  const bad = (message: string): CompanyQuery => ({ ok: false, code: "invalid_parameter", message });
  const params: Record<string, string | number | boolean | string[]> = {};

  for (const key of search.keys()) {
    if (!KNOWN.has(key)) {
      return { ok: false, code: "unknown_parameter", message: `Unknown parameter "${key}".` };
    }
  }

  for (const key of LIST_FILTERS) {
    const raw = search.get(key);
    if (raw === null) continue;
    let values = raw
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
    if (values.length === 0) return bad(`"${key}" needs at least one value.`);
    if (values.length > 20 || values.some((v) => v.length > 100)) return bad(`"${key}" has too many or too long values.`);
    if (key === "batch") values = values.map((v) => v.toUpperCase());
    if (key === "status" || key === "stage") values = values.map(capitalize);
    if (key === "hq_state") values = values.map((v) => v.toUpperCase());
    if (key === "source") values = values.map((v) => v.toLowerCase());
    params[key] = values;
  }

  const q = search.get("q")?.trim();
  if (q !== undefined) {
    if (q === "" || q.length > 200) return bad('"q" must be between 1 and 200 characters.');
    params["q"] = q;
  }

  const hiring = search.get("hiring");
  if (hiring !== null) {
    if (hiring !== "true" && hiring !== "false") return bad('"hiring" must be true or false.');
    params["hiring"] = hiring === "true";
  }

  for (const key of ["team_size_min", "team_size_max"] as const) {
    const raw = search.get(key);
    if (raw === null) continue;
    if (!/^\d{1,7}$/.test(raw)) return bad(`"${key}" must be a whole number.`);
    params[key] = Number(raw);
  }

  for (const key of ["launched_after", "launched_before"] as const) {
    const raw = search.get(key);
    if (raw === null) continue;
    const time = Date.parse(raw);
    if (Number.isNaN(time)) return bad(`"${key}" must be a date such as 2024-01-01.`);
    params[key] = new Date(time).toISOString();
  }

  for (const key of ["raised_after", "raised_before"] as const) {
    const raw = search.get(key);
    if (raw === null) continue;
    const time = Date.parse(raw);
    if (Number.isNaN(time)) return bad(`"${key}" must be a date such as 2026-11-01.`);
    params[key] = new Date(time).toISOString().slice(0, 10);
  }

  for (const key of ["raised_min", "raised_max"] as const) {
    const raw = search.get(key);
    if (raw === null) continue;
    if (!/^\d{1,15}$/.test(raw)) return bad(`"${key}" must be a whole number of US dollars.`);
    params[key] = Number(raw);
  }

  const sort = search.get("sort");
  if (sort !== null) {
    if (!(SORTS as readonly string[]).includes(sort)) return bad(`"sort" must be one of ${SORTS.join(", ")}.`);
    // The database reads a bare last_raise_date as newest first, so ascending is sent with a plus.
    params["sort"] = sort === "last_raise_date" ? "+last_raise_date" : sort;
  } else {
    params["sort"] = q ? "relevance" : "-launched_at";
  }

  let limit = DEFAULT_PAGE_SIZE;
  const rawLimit = search.get("limit");
  if (rawLimit !== null) {
    if (!/^\d{1,6}$/.test(rawLimit) || Number(rawLimit) < 1) return bad('"limit" must be a whole number from 1 to 100.');
    limit = Math.min(Number(rawLimit), MAX_PAGE_SIZE);
  }

  let offset = 0;
  const cursor = search.get("cursor");
  if (cursor !== null) {
    const decoded = decodeCursor(cursor);
    if (decoded === null) return { ok: false, code: "invalid_cursor", message: "The cursor is not valid. Use the next_cursor value of the previous page." };
    offset = decoded;
  }

  params["limit"] = limit;
  params["offset"] = offset;
  return { ok: true, params, limit, offset };
}
