import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/code-block";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { useApiBase } from "@/hooks/use-api-base";
import { EXAMPLE_COMPANY_SHORT, EXAMPLE_LIST_META } from "@/lib/backed/examples";
import { companyCountsQuery } from "@/lib/backed/queries";

const TITLE = "Backed: every VC-backed startup, one API";
const DESCRIPTION =
  "Filter startups by investor, batch, industry, location, stage and hiring status. One key, clean JSON.";

// The home route ships no og:image, so serve-time hosting can inject the project's social preview.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(companyCountsQuery),
  component: Landing,
  errorComponent: () => (
    <div className="p-8 text-center">
      <p>This page did not load. Refresh to try again.</p>
    </div>
  ),
  notFoundComponent: () => (
    <div className="p-8 text-center">
      <p>This page does not exist.</p>
    </div>
  ),
});

const FILTERS = ["investor", "batch", "industry", "location", "status", "team size", "hiring"];

const STEPS = [
  { title: "Sign up", text: "Create an account with your email and a password." },
  { title: "Copy your key", text: "Create an API key in the dashboard. It is shown once, so store it safely." },
  { title: "Call the API", text: "Send the key in the Authorization header and filter companies with query parameters." },
];

const RESPONSE = JSON.stringify({ data: [EXAMPLE_COMPANY_SHORT], ...EXAMPLE_LIST_META }, null, 2);

function Landing() {
  const { data: counts } = useSuspenseQuery(companyCountsQuery);
  const apiBase = useApiBase();
  const curl = `curl "${apiBase}/companies?batch=W24&hiring=true" \\\n  -H "Authorization: Bearer bk_your_api_key"`;

  return (
    <div className="flex min-h-screen flex-col bg-console">
      <SiteHeader />
      <main className="flex-1">
        <section className="mx-auto max-w-5xl px-4 pb-10 pt-12 sm:pb-14 sm:pt-20">
          {counts ? (
            <p data-testid="company-count" className="mb-4 text-caption text-muted-foreground">
              <span className="font-medium text-foreground">{counts.total.toLocaleString("en-US")}</span> companies in
              the database right now
            </p>
          ) : null}
          <h1 className="max-w-2xl text-landing-sm sm:text-landing">Every VC-backed startup. One API.</h1>
          <p className="mt-3 max-w-xl text-subtitle text-muted-foreground">{DESCRIPTION}</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <Button asChild size="lg">
              <Link to="/auth" search={{ mode: "signup" }}>
                Get API key
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/docs">Read the docs</Link>
            </Button>
          </div>
        </section>

        {counts ? (
          <section aria-label="Companies by source" className="mx-auto max-w-5xl px-4 pb-10">
            <dl className="grid grid-cols-2 overflow-hidden rounded-lg border border-border bg-background md:grid-cols-4">
              {[
                { label: "Y Combinator", value: counts.yc, testId: "count-yc" },
                { label: "a16z", value: counts.a16z, testId: "count-a16z" },
                { label: "a16z speedrun", value: counts.a16z_speedrun, testId: "count-speedrun" },
                { label: "SEC raises, last 90 days", value: counts.sec_recent, testId: "count-sec" },
              ].map((item) => (
                <div key={item.label} className="-mb-px -mr-px border-b border-r border-border px-4 py-3">
                  <dt className="text-caption text-muted-foreground">{item.label}</dt>
                  <dd data-testid={item.testId} className="mt-0.5 text-subtitle tabular-nums">
                    {item.value.toLocaleString("en-US")}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        <section aria-label="Example request" className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-3 px-4 lg:grid-cols-2">
          <CodeBlock title="Request" code={curl} />
          <CodeBlock title="Response, shortened" code={RESPONSE} maxHeight={320} />
        </section>

        <section aria-labelledby="filters-heading" className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
          <h2 id="filters-heading" className="text-subtitle">
            Filter by
          </h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {FILTERS.map((filter) => (
              <li
                key={filter}
                className="rounded-md border border-border bg-background px-2.5 py-1 font-mono text-caption text-foreground"
              >
                {filter}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="how-heading" className="border-t border-border bg-background">
          <div className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
            <h2 id="how-heading" className="text-title">
              How it works
            </h2>
            <ol className="mt-5 grid gap-3 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="rounded-lg border border-border bg-background p-4">
                  <span className="font-mono text-caption text-primary">{index + 1}</span>
                  <h3 className="mt-2 text-subtitle">{step.title}</h3>
                  <p className="mt-1 text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
