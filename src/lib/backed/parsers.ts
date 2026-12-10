import { domainFromUrl } from "./normalize";
import { SPEEDRUN_URL } from "./sources";

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
  eacute: "é",
  uuml: "ü",
  ouml: "ö",
  auml: "ä",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) return String.fromCodePoint(parseInt(body.slice(2), 16));
    if (body.startsWith("#")) return String.fromCodePoint(Number(body.slice(1)));
    return NAMED[body.toLowerCase()] ?? whole;
  });
}

/** Company names from a16z's investment list page: plain list items, without blanks, placeholders or repeats. */
export function parseA16zList(html: string): string[] {
  const start = html.indexOf('id="section--');
  const body = start === -1 ? "" : html.slice(start);
  const seen = new Set<string>();
  const names: string[] = [];
  for (const match of body.matchAll(/<li>\s*([^<]*?)\s*<\/li>/g)) {
    const name = decodeEntities(match[1] ?? "").replace(/\s+/g, " ").trim();
    if (name === "" || /^\[.*\]$/.test(name)) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** One row handed to the merge routine for an investor list source. */
export type SourceRow = {
  name: string;
  source_url: string;
  website?: string | null;
  domain?: string | null;
  one_liner?: string | null;
  long_description?: string | null;
  logo_url?: string | null;
  industries?: string[];
  locations?: string[];
  team_size?: number | null;
  cohort?: string | null;
};

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const record = (v: unknown): Record<string, unknown> | null =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function nextPageProps(html: string): Record<string, unknown> | null {
  const match = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!match) return null;
  try {
    return record(record(record(JSON.parse(match[1] ?? ""))?.["props"])?.["pageProps"]);
  } catch {
    return null;
  }
}

export type SpeedrunListing = { slug: string; row: SourceRow };

/** Companies and cohort names embedded in a speedrun.a16z.com/companies page. Null when the page has no such data. */
export function parseSpeedrunList(html: string): { cohorts: string[]; companies: SpeedrunListing[] } | null {
  const props = nextPageProps(html);
  const list = record(props?.["list"])?.["companies"];
  if (!Array.isArray(list)) return null;
  const cohortOptions = record(props?.["options"])?.["cohorts"];
  const cohorts = Array.isArray(cohortOptions) ? cohortOptions.filter((c): c is string => typeof c === "string") : [];
  const companies: SpeedrunListing[] = [];
  for (const item of list) {
    const c = record(item);
    const slug = text(c?.["slug"]);
    const name = text(c?.["name"]);
    if (!c || !slug || !name) continue;
    const industries = Array.isArray(c["industries"])
      ? c["industries"].filter((i): i is string => typeof i === "string" && i.trim() !== "")
      : [];
    const location = text(c["location"]);
    const teamSize = c["teamSize"];
    const logo = text(c["logoUrl"]);
    companies.push({
      slug,
      row: {
        name,
        source_url: `${SPEEDRUN_URL}/${slug}`,
        one_liner: text(c["oneLiner"]),
        logo_url: logo && /^https?:\/\//.test(logo) ? logo : null,
        industries,
        locations: location ? [location] : [],
        team_size: typeof teamSize === "number" && Number.isFinite(teamSize) ? Math.round(teamSize) : null,
        cohort: text(c["cohort"]),
      },
    });
  }
  return { cohorts, companies };
}

/** Website and description from a speedrun company page. Null when the page has no such data. */
export function parseSpeedrunDetail(html: string): { website: string | null; domain: string | null; long_description: string | null } | null {
  const company = record(nextPageProps(html)?.["company"]);
  if (!company) return null;
  const website = text(company["websiteUrl"]);
  const description = Array.isArray(company["description"])
    ? company["description"].filter((p): p is string => typeof p === "string" && p.trim() !== "").join("\n\n")
    : text(company["description"]);
  return { website, domain: domainFromUrl(website), long_description: description || null };
}

export type FormDSearchPage = {
  total: number;
  filings: { accession: string; cik: string; issuer_name: string | null; form: string; filed_date: string }[];
};

/** One page of EDGAR full-text search results for Form D filings. */
export function parseFormDSearch(payload: unknown): FormDSearchPage {
  const hits = record(record(payload)?.["hits"]);
  const total = record(hits?.["total"])?.["value"];
  const list = hits?.["hits"];
  const filings: FormDSearchPage["filings"] = [];
  if (Array.isArray(list)) {
    for (const hit of list) {
      const source = record(record(hit)?.["_source"]);
      if (!source) continue;
      const accession = text(source["adsh"]);
      const ciks = source["ciks"];
      const cik = Array.isArray(ciks) ? text(ciks[0]) : null;
      const form = text(source["form"]);
      const filed = text(source["file_date"]);
      if (!accession || !cik || !filed || (form !== "D" && form !== "D/A")) continue;
      const names = source["display_names"];
      const display = Array.isArray(names) ? text(names[0]) : null;
      filings.push({
        accession,
        cik: String(Number(cik)),
        issuer_name: display ? display.replace(/\s*\(CIK \d+\)\s*$/, "").trim() : null,
        form,
        filed_date: filed,
      });
    }
  }
  return { total: typeof total === "number" ? total : filings.length, filings };
}

export type FormD = {
  cik: string;
  name: string;
  state: string | null;
  industryGroup: string | null;
  amountOffered: number | null;
  amountSold: number | null;
  dateOfFirstSale: string | null;
};

function xmlTag(source: string | null, name: string): string | null {
  if (!source) return null;
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(source);
  const value = match?.[1]?.trim();
  return value ? value : null;
}

const amount = (v: string | null): number | null => (v && /^\d{1,15}$/.test(v) ? Number(v) : null);

/** Reads the fields Backed stores from a Form D primary_doc.xml. Amounts stated as "Indefinite" become null. */
export function parseFormD(xml: string): FormD | null {
  const issuer = xmlTag(xml, "primaryIssuer");
  const cik = xmlTag(issuer, "cik");
  const name = xmlTag(issuer, "entityName");
  if (!cik || !name || !/^\d+$/.test(cik)) return null;
  const firstSale = xmlTag(xmlTag(xml, "dateOfFirstSale"), "value");
  const industry = xmlTag(xml, "industryGroupType");
  const state = xmlTag(xmlTag(issuer, "issuerAddress"), "stateOrCountry");
  return {
    cik: String(Number(cik)),
    name: decodeEntities(name),
    state: state ? decodeEntities(state) : null,
    industryGroup: industry ? decodeEntities(industry) : null,
    amountOffered: amount(xmlTag(xml, "totalOfferingAmount")),
    amountSold: amount(xmlTag(xml, "totalAmountSold")),
    dateOfFirstSale: firstSale && /^\d{4}-\d{2}-\d{2}$/.test(firstSale) ? firstSale : null,
  };
}

/** The human-readable SEC page of a Form D filing. */
export function formDUrl(cik: string, accession: string, rendered = true): string {
  const folder = `https://www.sec.gov/Archives/edgar/data/${Number(cik)}/${accession.replace(/-/g, "")}`;
  return rendered ? `${folder}/xslFormDX01/primary_doc.xml` : `${folder}/primary_doc.xml`;
}

// --- YC company pages -------------------------------------------------------------------

export type YcFounder = {
  name: string;
  title: string | null;
  bio: string | null;
  linkedin_url: string | null;
  twitter_url: string | null;
};

export type YcPage = {
  slug: string;
  founders: YcFounder[];
  year_founded: number | null;
  linkedin_url: string | null;
  twitter_url: string | null;
  github_url: string | null;
  crunchbase_url: string | null;
  facebook_url: string | null;
  open_jobs: number | null;
  primary_partner: string | null;
};

/** Reads the company object a YC company page embeds in its data-page attribute. Missing values stay null. */
export function parseYcCompanyPage(html: string): YcPage | null {
  const match = /\sdata-page="([^"]*)"/.exec(html);
  if (!match) return null;
  let props: Record<string, unknown> | null;
  try {
    props = record(record(JSON.parse(decodeEntities(match[1] ?? "")))?.["props"]);
  } catch {
    return null;
  }
  const company = record(props?.["company"]);
  const slug = text(company?.["slug"]);
  if (!company || !slug) return null;

  const founders: YcFounder[] = [];
  const listed = company["founders"];
  for (const item of Array.isArray(listed) ? listed : []) {
    const founder = record(item);
    const name = text(founder?.["full_name"]);
    if (!founder || !name) continue;
    founders.push({
      name,
      title: text(founder["title"]),
      bio: text(founder["founder_bio"]),
      linkedin_url: text(founder["linkedin_url"]),
      twitter_url: text(founder["twitter_url"]),
    });
  }

  const year = company["year_founded"];
  const jobs = props?.["jobPostings"];
  return {
    slug,
    founders,
    year_founded: typeof year === "number" && Number.isInteger(year) && year > 1800 && year < 2200 ? year : null,
    linkedin_url: text(company["linkedin_url"]),
    twitter_url: text(company["twitter_url"]),
    github_url: text(company["github_url"]),
    crunchbase_url: text(company["cb_url"]),
    facebook_url: text(company["fb_url"]),
    open_jobs: Array.isArray(jobs) ? jobs.length : null,
    primary_partner: text(record(company["primary_group_partner"])?.["full_name"]),
  };
}
