/** The public data sources Backed imports. Shared by the importers, the docs, the landing page and the dashboard. */
export const DATA_SOURCES = [
  {
    id: "yc",
    label: "Y Combinator",
    url: "https://yc-oss.github.io/api/companies/all.json",
    provides:
      "Launched Y Combinator companies: description, batch, industries, tags, status, stage, team size, locations and hiring status. The dataset's extra lists set the top company, nonprofit and founder background flags.",
  },
  {
    id: "yc_enrich",
    label: "YC company pages",
    url: "https://www.ycombinator.com/companies",
    provides:
      "Each Y Combinator company's public page: founders with title, bio, LinkedIn and Twitter links, year founded, company social links, number of open jobs and primary partner. Read a few companies at a time and refreshed about once a week.",
  },
  {
    id: "a16z",
    label: "a16z",
    url: "https://a16z.com/investment-list/",
    provides:
      "Company names from Andreessen Horowitz's public investment list. The list has names only, so other fields stay empty unless another source fills them.",
  },
  {
    id: "a16z_speedrun",
    label: "a16z speedrun",
    url: "https://speedrun.a16z.com/companies",
    provides:
      "Companies in the a16z speedrun program: name, website, description, industries, location, team size and cohort.",
  },
  {
    id: "sec_form_d",
    label: "SEC Form D",
    url: "https://www.sec.gov/edgar/search/#/forms=D",
    provides:
      "Recent US private fundraising filings (Form D and amendments) from SEC EDGAR: issuer name, state, industry group, amount offered, amount sold and filing date. Pooled investment funds are left out.",
  },
] as const;

export type ImportSource = (typeof DATA_SOURCES)[number]["id"];
export const IMPORT_SOURCES: readonly ImportSource[] = DATA_SOURCES.map((s) => s.id);

export const YC_API_URL = "https://yc-oss.github.io/api";
/** Extra lists of the YC dataset and the company flag each one sets. */
export const YC_LISTS = [
  { file: "top", flag: "top_company" },
  { file: "hiring", flag: "is_hiring" },
  { file: "women-founded", flag: "women_founded" },
  { file: "black-founded", flag: "black_founded" },
  { file: "hispanic-latino-founded", flag: "hispanic_latino_founded" },
  { file: "nonprofit", flag: "nonprofit" },
] as const;
export const A16Z_URL = "https://a16z.com/investment-list/";
export const SPEEDRUN_URL = "https://speedrun.a16z.com/companies";
export const A16Z_INVESTOR = "a16z";
export const SPEEDRUN_INVESTOR = "a16z speedrun";
/** Form D industry group used by funds, which are not startups. */
export const FORM_D_FUND_GROUP = "Pooled Investment Fund";
