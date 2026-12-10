import { useState, type FormEvent } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CodeBlock } from "@/components/code-block";
import { API_PATH, useApiBase } from "@/hooks/use-api-base";
import { apiKeysQuery, filterOptionsQuery, usageQuery } from "@/lib/backed/queries";
import type { FilterOptions } from "@/lib/backed.functions";

const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-base md:text-body focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring";

const DROPDOWNS: { param: keyof FilterOptions; label: string }[] = [
  { param: "investor", label: "Investor" },
  { param: "source", label: "Source" },
  { param: "batch", label: "Batch" },
  { param: "industry", label: "Industry" },
  { param: "country", label: "Country" },
  { param: "status", label: "Status" },
  { param: "stage", label: "Stage" },
];

type Result = { status: number; body: string };

export function Playground({ apiKey, onApiKeyChange }: { apiKey: string; onApiKeyChange: (key: string) => void }) {
  const queryClient = useQueryClient();
  const { data: options } = useSuspenseQuery(filterOptionsQuery);
  const [values, setValues] = useState<Record<string, string>>({});
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const apiBase = useApiBase();

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value.trim() !== "") search.set(key, value.trim());
  }
  const queryString = search.toString().replace(/%2C/g, ",");
  const path = `/companies${queryString ? `?${queryString}` : ""}`;
  const curl = `curl "${apiBase}${path}" \\\n  -H "Authorization: Bearer ${apiKey.trim() || "bk_your_api_key"}"`;

  const set = (key: string, value: string) => setValues((prev) => ({ ...prev, [key]: value }));

  async function run(event: FormEvent) {
    event.preventDefault();
    setRunning(true);
    try {
      const response = await fetch(`${API_PATH}${path}`, { headers: { Authorization: `Bearer ${apiKey.trim()}` } });
      const raw = await response.text();
      let body = raw;
      try {
        body = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        // keep the raw text
      }
      setResult({ status: response.status, body });
    } catch {
      setResult({ status: 0, body: "The request could not be sent. Check your connection and try again." });
    }
    setRunning(false);
    void queryClient.invalidateQueries({ queryKey: usageQuery.queryKey });
    void queryClient.invalidateQueries({ queryKey: apiKeysQuery.queryKey });
  }

  return (
    <section aria-labelledby="playground-heading" className="min-w-0 rounded-lg border border-border bg-background">
      <div className="border-b border-border px-4 py-3">
        <h2 id="playground-heading" className="text-subtitle">
          Playground
        </h2>
        <p className="text-muted-foreground">Pick filters, paste a key and run GET /v1/companies.</p>
      </div>
      <form onSubmit={run} className="grid grid-cols-1 gap-4 px-4 py-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {DROPDOWNS.map(({ param, label }) => (
            <div key={param} className="grid min-w-0 gap-1.5">
              <Label htmlFor={`pg-${param}`}>{label}</Label>
              <select
                id={`pg-${param}`}
                className={SELECT_CLASS}
                value={values[param] ?? ""}
                onChange={(e) => set(param, e.target.value)}
              >
                <option value="">Any</option>
                {options[param].map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.value} ({option.count.toLocaleString("en-US")})
                  </option>
                ))}
              </select>
            </div>
          ))}
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="pg-hiring">Hiring</Label>
            <select
              id="pg-hiring"
              className={SELECT_CLASS}
              value={values["hiring"] ?? ""}
              onChange={(e) => set("hiring", e.target.value)}
            >
              <option value="">Any</option>
              <option value="true">Hiring</option>
              <option value="false">Not hiring</option>
            </select>
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label htmlFor="pg-limit">Limit</Label>
            <select
              id="pg-limit"
              className={SELECT_CLASS}
              value={values["limit"] ?? ""}
              onChange={(e) => set("limit", e.target.value)}
            >
              <option value="">25 (default)</option>
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="50">50</option>
              <option value="100">100</option>
            </select>
          </div>
          <div className="col-span-2 grid min-w-0 gap-1.5 md:col-span-4">
            <Label htmlFor="pg-q">Search</Label>
            <Input
              id="pg-q"
              placeholder="e.g. developer tools"
              value={values["q"] ?? ""}
              onChange={(e) => set("q", e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="pg-key">API key</Label>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <Input
              id="pg-key"
              className="font-mono"
              placeholder="bk_..."
              autoComplete="off"
              spellCheck={false}
              required
              value={apiKey}
              onChange={(e) => onApiKeyChange(e.target.value)}
            />
            <Button type="submit" disabled={running}>
              {running ? "Running" : "Run request"}
            </Button>
          </div>
          <p className="text-caption text-muted-foreground">
            Paste one of your keys. We never store keys, so we cannot fill this in for you later.
          </p>
        </div>

        <CodeBlock title="curl" code={curl} />
        {result ? (
          <div data-testid="playground-result">
            <CodeBlock
              title={result.status === 0 ? "Response" : `Response, status ${result.status}`}
              code={result.body}
              maxHeight={420}
            />
          </div>
        ) : null}
      </form>
    </section>
  );
}
