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
