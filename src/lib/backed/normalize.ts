export const COMPANY_STATUSES = ["Active", "Acquired", "Public", "Inactive"] as const;
export type CompanyStatus = (typeof COMPANY_STATUSES)[number];

const SEASONS: Record<string, string> = { winter: "W", summer: "S", fall: "F", spring: "X" };

/** "Winter 2024" -> "W24", "Spring 2025" -> "X25". Unknown shapes give null. */
export function normalizeBatch(batch: unknown): string | null {
  if (typeof batch !== "string") return null;
  const value = batch.trim();
  const long = /^(winter|summer|fall|spring)\s+(\d{4})$/i.exec(value);
  if (long) {
    const letter = SEASONS[(long[1] ?? "").toLowerCase()];
    return letter ? `${letter}${(long[2] ?? "").slice(2)}` : null;
  }
  const short = /^([WSFX])(\d{2})$/i.exec(value);
  return short ? `${(short[1] ?? "").toUpperCase()}${short[2] ?? ""}` : null;
}

// Hosts shared by many companies: a match on these says nothing about which company it is.
const SHARED_HOSTS = new Set([
  "github.com",
  "linktr.ee",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "facebook.com",
  "instagram.com",
  "producthunt.com",
  "ycombinator.com",
  "apps.apple.com",
  "play.google.com",
  "google.com",
  "docs.google.com",
  "sites.google.com",
  "notion.so",
  "medium.com",
  "youtube.com",
]);

/** "https://www.Stripe.com/payments" -> "stripe.com". */
export function domainFromUrl(url: unknown): string | null {
  if (typeof url !== "string" || url.trim() === "") return null;
  const raw = url.trim();
  try {
    const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`).hostname
      .toLowerCase()
      .replace(/^www\./, "");
    if (!host.includes(".") || SHARED_HOSTS.has(host)) return null;
    return host;
  } catch {
    return null;
  }
}

export function slugify(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "company";
}

const COUNTRY_ALIASES: Record<string, string> = {
  usa: "United States",
  us: "United States",
  "u.s.": "United States",
  "u.s.a.": "United States",
  "united states of america": "United States",
  uk: "United Kingdom",
  "u.k.": "United Kingdom",
};

export function normalizeCountry(country: unknown): string | null {
  if (typeof country !== "string" || country.trim() === "") return null;
  const value = country.trim();
  return COUNTRY_ALIASES[value.toLowerCase()] ?? value;
}

/** Country of the first real location: "San Francisco, CA, USA" -> "United States". */
export function countryFromLocations(locations: string[]): string | null {
  for (const location of locations) {
    const last = location.split(",").at(-1)?.trim() ?? "";
    if (last && last.toLowerCase() !== "remote") return normalizeCountry(last);
  }
  return null;
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const textList = (v: unknown): string[] =>
  Array.isArray(v)
    ? v.filter((x): x is string => typeof x === "string" && x.trim() !== "").map((x) => x.trim())
    : [];

export type CompanyRow = {
  slug: string;
  name: string;
  website: string | null;
  domain: string | null;
  one_liner: string | null;
  long_description: string | null;
  logo_url: string | null;
  investors: string[];
  yc_batch: string | null;
  yc_batch_original: string | null;
  industries: string[];
  tags: string[];
  status: CompanyStatus;
  stage: string | null;
  team_size: number | null;
  locations: string[];
  country: string | null;
  regions: string[];
  is_hiring: boolean;
  launched_at: string | null;
  source: string;
  source_url: string | null;
  /** YC's own company number; it stays the same when YC renames a company. */
  yc_id: number | null;
};

/** Maps one record of the yc-oss dataset to a companies row. Records without a name or slug are dropped. */
export function mapYcCompany(raw: unknown): CompanyRow | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const slug = text(r["slug"]);
  const name = text(r["name"]);
  if (!slug || !name) return null;

  const website = text(r["website"]);
  const locations = (text(r["all_locations"]) ?? "")
    .split(";")
    .map((l) => l.trim())
    .filter(Boolean);
  const status = COMPANY_STATUSES.find((s) => s === r["status"]) ?? "Active";
  const launched = r["launched_at"];
  const teamSize = r["team_size"];
  const logo = text(r["small_logo_thumb_url"]);

  return {
    slug,
    name,
    website,
    domain: domainFromUrl(website),
    one_liner: text(r["one_liner"]),
    long_description: text(r["long_description"]),
    logo_url: logo && /^https?:\/\//.test(logo) ? logo : null,
    investors: ["Y Combinator"],
    yc_batch: normalizeBatch(r["batch"]),
    yc_batch_original: text(r["batch"]),
    industries: textList(r["industries"]),
    tags: textList(r["tags"]),
    status,
    stage: text(r["stage"]),
    team_size: typeof teamSize === "number" && Number.isFinite(teamSize) ? Math.round(teamSize) : null,
    locations,
    country: countryFromLocations(locations),
    regions: textList(r["regions"]),
    is_hiring: r["isHiring"] === true,
    launched_at:
      typeof launched === "number" && launched > 0 ? new Date(launched * 1000).toISOString() : null,
    source: "yc",
    source_url: text(r["url"]),
    yc_id: typeof r["id"] === "number" && Number.isInteger(r["id"]) ? r["id"] : null,
  };
}

/** RFC 4180 style CSV: quoted cells, doubled quotes, commas and line breaks inside quotes. */
export function parseCsv(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    if (quoted) {
      if (ch === '"') {
        if (src.charAt(i + 1) === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src.charAt(i + 1) === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

export const PORTFOLIO_COLUMNS = [
  "name",
  "website",
  "one_liner",
  "investors",
  "industries",
  "country",
  "stage",
  "status",
] as const;

export type PortfolioRow = {
  name: string;
  slug: string;
  website: string | null;
  domain: string | null;
  one_liner: string | null;
  investors: string[];
  industries: string[];
  country: string | null;
  stage: string | null;
  status: CompanyStatus;
};

export type PortfolioParse = {
  rows: PortfolioRow[];
  skipped: { line: number; reason: string }[];
  error?: string;
};

const splitList = (v: string): string[] => [
  ...new Set(
    v
      .split(/[;|]/)
      .map((x) => x.trim())
      .filter(Boolean),
  ),
];

/** Reads an investor portfolio CSV. Lists inside a cell (investors, industries) are separated by ";" or "|". */
export function parsePortfolioCsv(input: string): PortfolioParse {
  const table = parseCsv(input);
  const header = (table[0] ?? []).map((h) => h.trim().toLowerCase());
  if (!header.includes("name") || !header.includes("investors")) {
    return { rows: [], skipped: [], error: 'The first row must name the columns and include "name" and "investors".' };
  }
  const rows: PortfolioRow[] = [];
  const skipped: PortfolioParse["skipped"] = [];
  table.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const get = (column: string): string => {
      const at = header.indexOf(column);
      return at === -1 ? "" : (cells[at] ?? "").trim();
    };
    const name = get("name");
    const investors = splitList(get("investors"));
    if (!name) return void skipped.push({ line, reason: "Missing name" });
    if (investors.length === 0) return void skipped.push({ line, reason: "Missing investors" });
    const statusRaw = get("status");
    const status = statusRaw
      ? COMPANY_STATUSES.find((s) => s.toLowerCase() === statusRaw.toLowerCase())
      : "Active";
    if (!status) {
      return void skipped.push({ line, reason: `Unknown status "${statusRaw}" (use ${COMPANY_STATUSES.join(", ")})` });
    }
    const website = get("website") || null;
    rows.push({
      name,
      slug: slugify(name),
      website,
      domain: domainFromUrl(website),
      one_liner: get("one_liner") || null,
      investors,
      industries: splitList(get("industries")),
      country: normalizeCountry(get("country")),
      stage: get("stage") || null,
      status,
    });
  });
  return { rows, skipped };
}
