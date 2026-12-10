import type { ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { CodeBlock } from "@/components/code-block";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { useApiBase } from "@/hooks/use-api-base";
import {
  EXAMPLE_COMPANY,
  EXAMPLE_FILTERS,
  EXAMPLE_FOUNDERS,
  EXAMPLE_LIST_META,
  EXAMPLE_STATS,
} from "@/lib/backed/examples";
import {
  DEFAULT_PAGE_SIZE,
  MAX_ACTIVE_KEYS,
  MAX_PAGE_SIZE,
  RATE_LIMIT_PER_DAY,
  RATE_LIMIT_PER_MINUTE,
} from "@/lib/backed/limits";
import { encodeCursor } from "@/lib/backed/query";
import { DATA_SOURCES } from "@/lib/backed/sources";

const TITLE = "API documentation | Backed";
const DESCRIPTION =
  "Every Backed endpoint and filter, with authentication, rate limits, errors and pagination, each with a curl example.";

export const Route = createFileRoute("/docs")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Docs,
});

const NAV = [
  { id: "base-url", label: "Base URL" },
  { id: "authentication", label: "Authentication" },
  { id: "rate-limits", label: "Rate limits" },
  { id: "errors", label: "Errors" },
  { id: "pagination", label: "Pagination" },
  { id: "list-companies", label: "List companies" },
  { id: "filters", label: "Filters" },
  { id: "get-company", label: "Get a company" },
  { id: "company-fields", label: "Company fields" },
  { id: "list-founders", label: "List founders" },
  { id: "filter-values", label: "Filter values" },
  { id: "stats", label: "Stats" },
  { id: "data-sources", label: "Data sources" },
];

const FILTERS: { name: string; type: string; text: string; example: string }[] = [
  { name: "q", type: "text", text: "Full-text search in name, one-liner and description. Sorted by relevance unless sort is set.", example: "q=developer tools" },
  { name: "investor", type: "list", text: "Backed by any of these investors, for example Y Combinator, a16z or a16z speedrun.", example: "investor=a16z,a16z speedrun" },
  { name: "source", type: "list", text: "Came from any of these data sources: yc, a16z, a16z_speedrun, sec_form_d.", example: "source=sec_form_d" },
  { name: "batch", type: "list", text: "Y Combinator batch in short form: W, S, F or X (spring) plus the year.", example: "batch=W24,S24" },
  { name: "industry", type: "list", text: "In any of these industries.", example: "industry=Fintech,B2B" },
  { name: "tag", type: "list", text: "Has any of these tags.", example: "tag=AI" },
  { name: "country", type: "list", text: "Country of the main location.", example: "country=United States" },
  { name: "location", type: "list", text: "Any location contains this text. Not case-sensitive.", example: "location=London" },
  { name: "region", type: "list", text: "In any of these regions.", example: "region=Europe" },
  { name: "hq_state", type: "list", text: "Headquarters state or country code as stated in the SEC filing, for example CA or NY.", example: "hq_state=CA,NY" },
  { name: "status", type: "list", text: "Active, Acquired, Public, Inactive, or Unknown when the source does not say.", example: "status=Active" },
  { name: "stage", type: "list", text: "Company stage, for example Early or Growth.", example: "stage=Growth" },
  { name: "hiring", type: "true or false", text: "Whether the company is hiring.", example: "hiring=true" },
  { name: "has_open_jobs", type: "true or false", text: "Whether the company's YC page lists at least one open job.", example: "has_open_jobs=true" },
  { name: "top_company", type: "true or false", text: "On Y Combinator's top companies list.", example: "top_company=true" },
  { name: "nonprofit", type: "true or false", text: "On Y Combinator's nonprofit list.", example: "nonprofit=true" },
  { name: "women_founded", type: "true or false", text: "On Y Combinator's women-founded list. Empty while the YC dataset publishes no such list.", example: "women_founded=true" },
  { name: "black_founded", type: "true or false", text: "On Y Combinator's Black-founded list. Empty while the YC dataset publishes no such list.", example: "black_founded=true" },
  { name: "hispanic_latino_founded", type: "true or false", text: "On Y Combinator's Hispanic/Latino-founded list. Empty while the YC dataset publishes no such list.", example: "hispanic_latino_founded=true" },
  { name: "founder", type: "text", text: "A founder's name contains this text. Not case-sensitive.", example: "founder=Collison" },
  { name: "year_founded_min", type: "number", text: "Founded in this year or later.", example: "year_founded_min=2020" },
  { name: "year_founded_max", type: "number", text: "Founded in this year or earlier.", example: "year_founded_max=2015" },
  { name: "team_size_min", type: "number", text: "At least this many people.", example: "team_size_min=10" },
  { name: "team_size_max", type: "number", text: "At most this many people.", example: "team_size_max=50" },
  { name: "launched_after", type: "date", text: "Launched on or after this date.", example: "launched_after=2024-01-01" },
  { name: "launched_before", type: "date", text: "Launched on or before this date.", example: "launched_before=2024-12-31" },
  { name: "raised_after", type: "date", text: "Latest SEC Form D filing on or after this date.", example: "raised_after=2026-11-01" },
  { name: "raised_before", type: "date", text: "Latest SEC Form D filing on or before this date.", example: "raised_before=2026-11-30" },
  { name: "raised_min", type: "number", text: "Amount sold in the latest filing, in US dollars, at least this much.", example: "raised_min=1000000" },
  { name: "raised_max", type: "number", text: "Amount sold in the latest filing, in US dollars, at most this much.", example: "raised_max=50000000" },
  { name: "sort", type: "text", text: "name, team_size, launched_at or last_raise_date for ascending order; add a leading minus for descending. Default: newest first (-launched_at).", example: "sort=-last_raise_date" },
  { name: "limit", type: "number", text: `Page size. Default ${DEFAULT_PAGE_SIZE}, maximum ${MAX_PAGE_SIZE}.`, example: "limit=50" },
  { name: "cursor", type: "text", text: "The next_cursor value of the previous page.", example: `cursor=${encodeCursor(DEFAULT_PAGE_SIZE)}` },
];

const FIELDS: { name: string; text: string }[] = [
  { name: "yc_url", text: "The company's page on ycombinator.com." },
  { name: "top_company", text: "True when the company is on Y Combinator's top companies list." },
  { name: "nonprofit", text: "True when the company is on Y Combinator's nonprofit list." },
  { name: "women_founded, black_founded, hispanic_latino_founded", text: "From the lists of the same name in the YC dataset. Null while the dataset publishes those lists empty." },
  { name: "founders", text: "Founders as listed on the YC page: name, title, bio, linkedin_url and twitter_url." },
  { name: "year_founded", text: "Year the company was founded, as stated on the YC page." },
  { name: "linkedin_url, twitter_url, github_url, crunchbase_url, facebook_url", text: "The company's links as stated on the YC page." },
  { name: "open_jobs", text: "Number of job listings on the YC page when it was last read." },
  { name: "primary_partner", text: "The company's primary Y Combinator partner, when the page shows one." },
  { name: "enriched_at", text: "When the YC page was last read. Null until then, and the fields above are null too." },
  { name: "investors, investor_sources, sources", text: "Who backed the company, where each investor was found, and which data sources the record came from." },
  { name: "last_raise_date, last_raise_amount, raises", text: "From SEC Form D filings; see Data sources." },
];

const ERRORS: { status: number; code: string; text: string }[] = [
  { status: 400, code: "invalid_parameter", text: "A filter has a value that cannot be read." },
  { status: 400, code: "unknown_parameter", text: "The query has a parameter the API does not know." },
  { status: 400, code: "invalid_cursor", text: "The cursor did not come from a previous page." },
  { status: 401, code: "missing_api_key", text: "No Authorization header was sent." },
  { status: 401, code: "invalid_api_key", text: "The key does not exist." },
  { status: 401, code: "revoked_api_key", text: "The key was revoked in the dashboard." },
  { status: 404, code: "not_found", text: "No such company or endpoint." },
  { status: 405, code: "method_not_allowed", text: "Only GET requests are supported." },
  { status: 429, code: "rate_limit_exceeded", text: "Too many requests. Wait for retry_after seconds." },
  { status: 500, code: "internal_error", text: "Something failed on our side." },
];

const pretty = (value: unknown) => JSON.stringify(value, null, 2);
const AUTH = '-H "Authorization: Bearer bk_your_api_key"';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-16 border-t border-border py-8 first:border-t-0 first:pt-0">
      <h2 id={`${id}-heading`} className="text-title">
        {title}
      </h2>
      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3">{children}</div>
    </section>
  );
}

function Endpoint({ path }: { path: string }) {
  return (
    <p className="flex min-w-0 flex-wrap items-center gap-2 font-mono">
      <span className="rounded-md border border-border bg-background px-1.5 text-caption text-primary">GET</span>
      <span className="break-all">{path}</span>
    </p>
  );
}

const Mono = ({ children }: { children: ReactNode }) => (
  <code className="rounded-sm bg-muted px-1 font-mono text-caption">{children}</code>
);

function Docs() {
  const base = useApiBase();

  return (
    <div className="flex min-h-screen flex-col bg-console">
      <SiteHeader />
      <div className="mx-auto grid w-full max-w-5xl flex-1 gap-8 px-4 py-8 md:grid-cols-[160px_minmax(0,1fr)]">
        <nav aria-label="Documentation" className="hidden md:block">
          <ul className="sticky top-20 grid gap-1">
            {NAV.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="text-muted-foreground transition-colors hover:text-foreground">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <main className="min-w-0">
          <h1 className="text-landing-sm sm:text-landing">API documentation</h1>
          <p className="mb-8 mt-2 max-w-xl text-muted-foreground">
            Backed is a read-only JSON API over HTTPS. Every response is JSON, and CORS is enabled so you can call it
            from a browser.
          </p>

          <Section id="base-url" title="Base URL">
            <p>All endpoints start with this address.</p>
            <CodeBlock title="Base URL" code={base} />
          </Section>

          <Section id="authentication" title="Authentication">
            <p>
              Create a key in the dashboard and send it with every request in the <Mono>Authorization</Mono> header.
              Keys look like <Mono>bk_</Mono> followed by 32 letters and digits. You can have up to {MAX_ACTIVE_KEYS}{" "}
              active keys, and a revoked key stops working at once.
            </p>
            <CodeBlock title="Request" code={`curl "${base}/stats" \\\n  ${AUTH}`} />
            <CodeBlock
              title="Response without a valid key, status 401"
              code={pretty({ error: { code: "invalid_api_key", message: "This API key is not valid." } })}
            />
          </Section>

          <Section id="rate-limits" title="Rate limits">
            <p>
              Each key allows {RATE_LIMIT_PER_MINUTE} requests per minute and{" "}
              {RATE_LIMIT_PER_DAY.toLocaleString("en-US")} requests per day (the day resets at midnight UTC). Over the
              limit you get status 429 with <Mono>retry_after</Mono> in seconds, also sent as the{" "}
              <Mono>Retry-After</Mono> header. <Mono>X-RateLimit-Remaining</Mono> tells you how many requests are left
              in the current minute.
            </p>
            <CodeBlock title="Request" code={`curl -i "${base}/companies" \\\n  ${AUTH}`} />
            <CodeBlock
              title="Response over the limit, status 429"
              code={pretty({
                error: {
                  code: "rate_limit_exceeded",
                  message: `Rate limit of ${RATE_LIMIT_PER_MINUTE} requests per minute reached. Retry in 31 seconds.`,
                  retry_after: 31,
                },
              })}
            />
          </Section>

          <Section id="errors" title="Errors">
            <p>
              Errors always have the same shape: an <Mono>error</Mono> object with a <Mono>code</Mono> and a{" "}
              <Mono>message</Mono>.
            </p>
            <CodeBlock title="Request" code={`curl "${base}/companies/does-not-exist" \\\n  ${AUTH}`} />
            <CodeBlock
              title="Response, status 404"
              code={pretty({ error: { code: "not_found", message: 'No company with the slug "does-not-exist".' } })}
            />
            <div className="overflow-x-auto rounded-lg border border-border bg-background">
              <table className="w-full min-w-[480px] text-left">
                <thead className="border-b border-border text-caption text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Code</th>
                    <th className="px-3 py-2 font-medium">Meaning</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {ERRORS.map((error) => (
                    <tr key={error.code}>
                      <td className="px-3 py-2 font-mono text-caption">{error.status}</td>
                      <td className="px-3 py-2 font-mono text-caption">{error.code}</td>
                      <td className="px-3 py-2 text-muted-foreground">{error.text}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>

          <Section id="pagination" title="Pagination">
            <p>
              Lists return up to <Mono>limit</Mono> companies (default {DEFAULT_PAGE_SIZE}, maximum {MAX_PAGE_SIZE}),
              the <Mono>total</Mono> number of matches and a <Mono>next_cursor</Mono>. Pass it as <Mono>cursor</Mono>{" "}
              with the same filters to get the next page. When <Mono>next_cursor</Mono> is null you have reached the
              end.
            </p>
            <CodeBlock
              title="Request"
              code={`curl "${base}/companies?batch=W24&hiring=true&cursor=${EXAMPLE_LIST_META.next_cursor}" \\\n  ${AUTH}`}
            />
            <CodeBlock
              title="Response, companies left out"
              code={pretty({ data: [], next_cursor: encodeCursor(2 * DEFAULT_PAGE_SIZE), total: EXAMPLE_LIST_META.total }).replace(
                '"data": []',
                '"data": [ ... ]',
              )}
            />
          </Section>

          <Section id="list-companies" title="List companies">
            <Endpoint path="/v1/companies" />
            <p>
              Returns companies that match every filter you send. Filters marked as list take several values separated
              by commas, and a company matches when it has any of them.
            </p>
            <CodeBlock title="Request" code={`curl "${base}/companies?batch=W24&hiring=true&limit=1" \\\n  ${AUTH}`} />
            <CodeBlock
              title="Response"
              code={pretty({ data: [EXAMPLE_COMPANY], next_cursor: encodeCursor(1), total: EXAMPLE_LIST_META.total })}
              maxHeight={420}
            />
          </Section>

          <Section id="filters" title="Filters">
            <p>
              All filters are optional query parameters of <Mono>/v1/companies</Mono>. Values of investor, industry,
              tag, country, region and source must be written exactly as <Mono>/v1/filters</Mono> returns them.
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border bg-background">
              {FILTERS.map((filter) => (
                <li key={filter.name} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-3">
                  <div className="min-w-0">
                    <span className="font-mono font-medium">{filter.name}</span>
                    <span className="ml-2 text-caption text-muted-foreground sm:ml-0 sm:block">{filter.type}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-muted-foreground">{filter.text}</p>
                    <code className="mt-1 block break-all font-mono text-caption">
                      curl "{base}/companies?{filter.example.replace(/ /g, "%20")}" {AUTH}
                    </code>
                  </div>
                </li>
              ))}
            </ul>
            <CodeBlock
              title="Several filters together"
              code={`curl "${base}/companies?industry=Fintech,B2B&country=United%20States&team_size_min=50&sort=-team_size" \\\n  ${AUTH}`}
            />
          </Section>

          <Section id="get-company" title="Get a company">
            <Endpoint path="/v1/companies/{slug}" />
            <p>Returns one company by its slug, or a 404 error when there is none.</p>
            <CodeBlock title="Request" code={`curl "${base}/companies/${EXAMPLE_COMPANY.slug}" \\\n  ${AUTH}`} />
            <CodeBlock title="Response" code={pretty({ data: EXAMPLE_COMPANY })} maxHeight={420} />
          </Section>

          <Section id="company-fields" title="Company fields">
            <p>
              Every company has the same fields. A field its sources do not state is null, and for the true or false
              flags null means the source says nothing, which is different from false.
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border bg-background">
              {FIELDS.map((field) => (
                <li key={field.name} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[190px_minmax(0,1fr)] sm:gap-3">
                  <span className="min-w-0 font-mono font-medium">
                    {field.name.split(", ").map((name) => (
                      <span key={name} className="block break-words">
                        {name}
                      </span>
                    ))}
                  </span>
                  <p className="min-w-0 text-muted-foreground">{field.text}</p>
                </li>
              ))}
            </ul>
            <CodeBlock
              title="Top companies with open jobs"
              code={`curl "${base}/companies?top_company=true&has_open_jobs=true" \\\n  ${AUTH}`}
            />
          </Section>

          <Section id="list-founders" title="List founders">
            <Endpoint path="/v1/founders" />
            <p>
              Returns founders of Y Combinator companies, each with their company, newest companies first. Optional
              parameters: <Mono>q</Mono> searches founder names, <Mono>batch</Mono> and <Mono>industry</Mono> take
              lists like the company filters, and <Mono>limit</Mono> and <Mono>cursor</Mono> page through the results
              the same way as companies.
            </p>
            <CodeBlock title="Request" code={`curl "${base}/founders?q=collison&limit=2" \\\n  ${AUTH}`} />
            <CodeBlock title="Response" code={pretty(EXAMPLE_FOUNDERS)} maxHeight={420} />
            <CodeBlock
              title="Founders of a batch in an industry"
              code={`curl "${base}/founders?batch=W24&industry=Fintech" \\\n  ${AUTH}`}
            />
          </Section>

          <Section id="filter-values" title="Filter values">
            <Endpoint path="/v1/filters" />
            <p>
              Every value you can filter by, with the number of companies, for investor, source, batch, industry,
              country, hq_state, status and stage, plus how many companies raised in the last 30 and 90 days.
            </p>
            <CodeBlock title="Request" code={`curl "${base}/filters" \\\n  ${AUTH}`} />
            <CodeBlock
              title="Response, first three values of each list"
              code={pretty({ data: EXAMPLE_FILTERS })}
              maxHeight={420}
            />
          </Section>

          <Section id="stats" title="Stats">
            <Endpoint path="/v1/stats" />
            <p>
              Totals for the whole database, by investor, by source, by batch and by industry, plus how many companies
              raised in the last 30 and 90 days.
            </p>
            <CodeBlock title="Request" code={`curl "${base}/stats" \\\n  ${AUTH}`} />
            <CodeBlock
              title="Response, first three values of each list"
              code={pretty({ data: EXAMPLE_STATS })}
              maxHeight={420}
            />
          </Section>

          <Section id="data-sources" title="Data sources">
            <p>
              Backed only stores what each source states. A field a source does not provide stays empty, and every
              company lists where it came from in <Mono>sources</Mono> and <Mono>investor_sources</Mono>. Each source
              is refreshed once a day, and YC company pages about once a week.
            </p>
            <ul className="divide-y divide-border rounded-lg border border-border bg-background">
              {DATA_SOURCES.map((source) => (
                <li key={source.id} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-3">
                  <div className="min-w-0">
                    <span className="font-medium">{source.label}</span>
                    <span className="ml-2 font-mono text-caption text-muted-foreground sm:ml-0 sm:block">
                      {source.id}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-muted-foreground">{source.provides}</p>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 block break-all font-mono text-caption text-primary hover:underline"
                    >
                      {source.url}
                    </a>
                  </div>
                </li>
              ))}
            </ul>
            <p>
              Raise fields (<Mono>last_raise_date</Mono>, <Mono>last_raise_amount</Mono>, <Mono>raises</Mono>,{" "}
              <Mono>industry_group</Mono>, <Mono>hq_state</Mono>) come from SEC Form D filings. Each entry in{" "}
              <Mono>raises</Mono> is one filing with its filing date, amount sold, amount offered and a link to the
              filing. Amounts a filing states as indefinite are null.
            </p>
            <CodeBlock
              title="Companies with a filing since a date, newest first"
              code={`curl "${base}/companies?raised_after=2026-11-01&sort=-last_raise_date" \\\n  ${AUTH}`}
            />
          </Section>
        </main>
      </div>
      <SiteFooter />
    </div>
  );
}
