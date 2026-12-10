import { describe, expect, it } from "vitest";
import { API_KEY_PATTERN, generateApiKey, sha256Hex } from "@/lib/backed/keys";
import { domainFromUrl, mapYcCompany, normalizeBatch, parsePortfolioCsv } from "@/lib/backed/normalize";
import { decodeCursor, encodeCursor, parseCompanyQuery } from "@/lib/backed/query";

describe("API keys", () => {
  it("are bk_ plus 32 random letters and digits", () => {
    const key = generateApiKey();
    expect(key).toMatch(/^bk_[A-Za-z0-9]{32}$/);
    expect(API_KEY_PATTERN.test(key)).toBe(true);
    expect(generateApiKey()).not.toBe(key);
  });

  it("are stored as a SHA-256 hash", async () => {
    expect(await sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("batch normalisation", () => {
  it("shortens YC batch names", () => {
    expect(normalizeBatch("Winter 2024")).toBe("W24");
    expect(normalizeBatch("Summer 2024")).toBe("S24");
    expect(normalizeBatch("Fall 2024")).toBe("F24");
    expect(normalizeBatch("Spring 2025")).toBe("X25");
    expect(normalizeBatch("Unspecified")).toBeNull();
  });
});

describe("YC import mapping", () => {
  it("maps a dataset record, keeps the original batch and sets the investor", () => {
    const row = mapYcCompany({
      name: "CircuitHub",
      slug: "circuithub",
      website: "https://circuithub.com",
      all_locations: "London, England, United Kingdom; Remote",
      team_size: 58,
      batch: "Winter 2012",
      status: "Active",
      isHiring: true,
      launched_at: 1322045523,
      industries: ["Industrials"],
      url: "https://www.ycombinator.com/companies/circuithub",
    });
    expect(row).toMatchObject({
      slug: "circuithub",
      domain: "circuithub.com",
      investors: ["Y Combinator"],
      yc_batch: "W12",
      yc_batch_original: "Winter 2012",
      locations: ["London, England, United Kingdom", "Remote"],
      country: "United Kingdom",
      is_hiring: true,
      launched_at: "2011-11-23T10:52:03.000Z",
    });
    expect(mapYcCompany({ name: "No slug" })).toBeNull();
  });
});

describe("portfolio CSV", () => {
  it("matches companies by website domain", () => {
    expect(domainFromUrl("https://www.Stripe.com/payments")).toBe("stripe.com");
    expect(domainFromUrl("stripe.com")).toBe("stripe.com");
    expect(domainFromUrl("")).toBeNull();
  });

  it("reads rows, splits investor lists and skips bad rows", () => {
    const csv = [
      "name,website,one_liner,investors,industries,country,stage,status",
      'Acme,https://www.acme.io,"Rockets, fast",a16z; Sequoia,Fintech|B2B,USA,Growth,public',
      ",https://x.io,,a16z,,,,",
      "Beta,,,a16z,,,,Zombie",
    ].join("\n");
    const { rows, skipped } = parsePortfolioCsv(csv);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      name: "Acme",
      slug: "acme",
      domain: "acme.io",
      one_liner: "Rockets, fast",
      investors: ["a16z", "Sequoia"],
      industries: ["Fintech", "B2B"],
      country: "United States",
      status: "Public",
    });
    expect(skipped.map((s) => s.line)).toEqual([3, 4]);
  });
});

describe("GET /v1/companies query", () => {
  it("defaults to 25 per page, newest first", () => {
    const query = parseCompanyQuery(new URLSearchParams(""));
    expect(query).toMatchObject({ ok: true, limit: 25, offset: 0, params: { sort: "-launched_at" } });
  });

  it("caps limit at 100", () => {
    expect(parseCompanyQuery(new URLSearchParams("limit=500"))).toMatchObject({ ok: true, limit: 100 });
  });

  it("splits comma-separated values and reads booleans", () => {
    const query = parseCompanyQuery(new URLSearchParams("industry=Fintech,B2B&batch=w24&hiring=true"));
    expect(query).toMatchObject({
      ok: true,
      params: { industry: ["Fintech", "B2B"], batch: ["W24"], hiring: true },
    });
  });

  it("rejects bad values and unknown parameters", () => {
    expect(parseCompanyQuery(new URLSearchParams("hiring=maybe"))).toMatchObject({ ok: false, code: "invalid_parameter" });
    expect(parseCompanyQuery(new URLSearchParams("limit=0"))).toMatchObject({ ok: false, code: "invalid_parameter" });
    expect(parseCompanyQuery(new URLSearchParams("sort=random"))).toMatchObject({ ok: false, code: "invalid_parameter" });
    expect(parseCompanyQuery(new URLSearchParams("industy=Fintech"))).toMatchObject({ ok: false, code: "unknown_parameter" });
    expect(parseCompanyQuery(new URLSearchParams("cursor=nope"))).toMatchObject({ ok: false, code: "invalid_cursor" });
  });

  it("round-trips cursors", () => {
    expect(decodeCursor(encodeCursor(50))).toBe(50);
    expect(parseCompanyQuery(new URLSearchParams(`cursor=${encodeCursor(50)}`))).toMatchObject({ ok: true, offset: 50 });
  });
});

import {
  formDUrl,
  parseA16zList,
  parseFormD,
  parseFormDSearch,
  parseSpeedrunDetail,
  parseSpeedrunList,
} from "@/lib/backed/parsers";

describe("a16z investment list", () => {
  it("keeps company names and drops blanks, placeholders and repeats", () => {
    const html = `<nav><li>Menu</li></nav><div id="section--0"><ul>
      <li>0x</li><li>[untitled]</li><li> Rigetti &amp; Co </li><li></li><li>Hilbert&#8217;s AI</li><li>0x</li></ul></div>`;
    expect(parseA16zList(html)).toEqual(["0x", "Rigetti & Co", "Hilbert’s AI"]);
  });
});

describe("a16z speedrun pages", () => {
  const page = (props: unknown) =>
    `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: props } })}</script></html>`;

  it("reads companies and cohorts from the embedded data", () => {
    const list = parseSpeedrunList(
      page({
        list: {
          companies: [
            { slug: "acme", name: "Acme", oneLiner: "Rockets", industries: ["Dev Tools"], location: "Palo Alto, California", cohort: "SR007", teamSize: 2 },
            { name: "No slug" },
          ],
        },
        options: { cohorts: ["SR006", "SR007"] },
      }),
    );
    expect(list?.cohorts).toEqual(["SR006", "SR007"]);
    expect(list?.companies).toHaveLength(1);
    expect(list?.companies[0]?.row).toMatchObject({
      name: "Acme",
      source_url: "https://speedrun.a16z.com/companies/acme",
      one_liner: "Rockets",
      cohort: "SR007",
      locations: ["Palo Alto, California"],
      team_size: 2,
    });
    expect(parseSpeedrunList("<html></html>")).toBeNull();
  });

  it("reads website and description from a company page", () => {
    expect(parseSpeedrunDetail(page({ company: { websiteUrl: "https://www.acme.io/", description: ["One.", "Two."] } }))).toEqual({
      website: "https://www.acme.io/",
      domain: "acme.io",
      long_description: "One.\n\nTwo.",
    });
  });
});

describe("SEC Form D", () => {
  const xml = `<?xml version="1.0"?><edgarSubmission><submissionType>D</submissionType>
    <primaryIssuer><cik>0002167003</cik><entityName>Smith &amp; Co Labs, Inc.</entityName>
      <issuerAddress><city>WASHINGTON</city><stateOrCountry>DC</stateOrCountry></issuerAddress></primaryIssuer>
    <issuerList><issuer><cik>0002167032</cik><entityName>Other Issuer LLC</entityName>
      <issuerAddress><stateOrCountry>NY</stateOrCountry></issuerAddress></issuer></issuerList>
    <offeringData><industryGroup><industryGroupType>Other Technology</industryGroupType></industryGroup>
      <typeOfFiling><dateOfFirstSale><value>2026-11-02</value></dateOfFirstSale></typeOfFiling>
      <offeringSalesAmounts><totalOfferingAmount>Indefinite</totalOfferingAmount><totalAmountSold>48172968</totalAmountSold></offeringSalesAmounts>
    </offeringData></edgarSubmission>`;

  it("reads the primary issuer, industry group, amounts and first sale date", () => {
    expect(parseFormD(xml)).toEqual({
      cik: "2167003",
      name: "Smith & Co Labs, Inc.",
      state: "DC",
      industryGroup: "Other Technology",
      amountOffered: null,
      amountSold: 48172968,
      dateOfFirstSale: "2026-11-02",
    });
    expect(parseFormD("<edgarSubmission></edgarSubmission>")).toBeNull();
  });

  it("lists D and D/A filings from a search page and builds the filing link", () => {
    const page = parseFormDSearch({
      hits: {
        total: { value: 230 },
        hits: [
          { _source: { adsh: "0002169641-26-000001", ciks: ["0002169641"], display_names: ["I BUILD X, INC.  (CIK 0002169641)"], form: "D", file_date: "2026-12-10" } },
          { _source: { adsh: "0000000001-26-000002", ciks: ["0000000001"], form: "10-K", file_date: "2026-12-10" } },
        ],
      },
    });
    expect(page.total).toBe(230);
    expect(page.filings).toEqual([
      { accession: "0002169641-26-000001", cik: "2169641", issuer_name: "I BUILD X, INC.", form: "D", filed_date: "2026-12-10" },
    ]);
    expect(formDUrl("2169641", "0002169641-26-000001")).toBe(
      "https://www.sec.gov/Archives/edgar/data/2169641/000216964126000001/xslFormDX01/primary_doc.xml",
    );
  });
});

describe("raise filters", () => {
  it("reads raise dates, amounts, source and state", () => {
    const query = parseCompanyQuery(
      new URLSearchParams("raised_after=2026-11-01&raised_min=1000000&source=SEC_FORM_D&hq_state=ca,ny&sort=-last_raise_date&investor=a16z,a16z speedrun"),
    );
    expect(query).toMatchObject({
      ok: true,
      params: {
        raised_after: "2026-11-01",
        raised_min: 1000000,
        source: ["sec_form_d"],
        hq_state: ["CA", "NY"],
        sort: "-last_raise_date",
        investor: ["a16z", "a16z speedrun"],
      },
    });
    expect(parseCompanyQuery(new URLSearchParams("raised_after=soon"))).toMatchObject({ ok: false, code: "invalid_parameter" });
    expect(parseCompanyQuery(new URLSearchParams("raised_max=lots"))).toMatchObject({ ok: false, code: "invalid_parameter" });
  });
});

import { parseYcCompanyPage } from "@/lib/backed/parsers";
import { parseFoundersQuery } from "@/lib/backed/query";

describe("YC company page", () => {
  // The page embeds its data as HTML-escaped JSON in a data-page attribute.
  const page = (props: unknown) =>
    `<html><body><div id="x" data-page="${JSON.stringify({ component: "ShowPage", props })
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")}"></div></body></html>`;

  it("reads founders, links, year founded, open jobs and partner as listed", () => {
    const result = parseYcCompanyPage(
      page({
        company: {
          slug: "acme",
          year_founded: 2019,
          linkedin_url: "https://www.linkedin.com/company/acme/",
          twitter_url: "",
          fb_url: null,
          cb_url: "https://www.crunchbase.com/organization/acme",
          github_url: "https://github.com/acme",
          primary_group_partner: { full_name: "Pat Partner" },
          founders: [
            { full_name: "Ada O'Neil", title: "Founder/CEO", founder_bio: 'Built "Acme" & more', linkedin_url: "https://www.linkedin.com/in/ada", twitter_url: null },
            { full_name: "Bo Li", title: "", founder_bio: "", linkedin_url: "", twitter_url: "https://twitter.com/bo" },
          ],
        },
        jobPostings: [{ id: 1 }, { id: 2 }],
      }),
    );
    expect(result).toEqual({
      slug: "acme",
      year_founded: 2019,
      linkedin_url: "https://www.linkedin.com/company/acme/",
      twitter_url: null,
      facebook_url: null,
      crunchbase_url: "https://www.crunchbase.com/organization/acme",
      github_url: "https://github.com/acme",
      open_jobs: 2,
      primary_partner: "Pat Partner",
      founders: [
        { name: "Ada O'Neil", title: "Founder/CEO", bio: 'Built "Acme" & more', linkedin_url: "https://www.linkedin.com/in/ada", twitter_url: null },
        { name: "Bo Li", title: null, bio: null, linkedin_url: null, twitter_url: "https://twitter.com/bo" },
      ],
    });
  });

  it("leaves what the page does not state empty, and gives nothing for a page without company data", () => {
    expect(parseYcCompanyPage(page({ company: { slug: "bare" } }))).toEqual({
      slug: "bare",
      founders: [],
      year_founded: null,
      linkedin_url: null,
      twitter_url: null,
      github_url: null,
      crunchbase_url: null,
      facebook_url: null,
      open_jobs: null,
      primary_partner: null,
    });
    expect(parseYcCompanyPage("<html><body>Not found</body></html>")).toBeNull();
  });
});

describe("YC filters and founders query", () => {
  it("reads the flag, year, open jobs and founder filters", () => {
    const query = parseCompanyQuery(
      new URLSearchParams("top_company=true&women_founded=false&nonprofit=true&has_open_jobs=true&year_founded_min=2015&year_founded_max=2020&founder=Collison"),
    );
    expect(query.ok && query.params).toMatchObject({
      top_company: true,
      women_founded: false,
      nonprofit: true,
      has_open_jobs: true,
      year_founded_min: 2015,
      year_founded_max: 2020,
      founder: "Collison",
    });
    expect(parseCompanyQuery(new URLSearchParams("top_company=yes"))).toMatchObject({ ok: false, code: "invalid_parameter" });
    expect(parseCompanyQuery(new URLSearchParams("year_founded_min=old"))).toMatchObject({ ok: false, code: "invalid_parameter" });
  });

  it("accepts q, batch and industry for founders and nothing else", () => {
    const query = parseFoundersQuery(new URLSearchParams("q=chesky&batch=w09&industry=Consumer,B2B&limit=500"));
    expect(query.ok && query.params).toEqual({ q: "chesky", batch: ["W09"], industry: ["Consumer", "B2B"], limit: 100, offset: 0 });
    expect(parseFoundersQuery(new URLSearchParams("hiring=true"))).toMatchObject({ ok: false, code: "unknown_parameter" });
  });
});
