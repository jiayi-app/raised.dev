import { useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { runImportNow } from "@/lib/backed.functions";
import { filterOptionsQuery, importStatusQuery } from "@/lib/backed/queries";
import { DATA_SOURCES, type ImportSource } from "@/lib/backed/sources";

export function DataSources() {
  const queryClient = useQueryClient();
  const {
    data: { runs, yc },
  } = useSuspenseQuery(importStatusQuery);
  const count = (n: number) => n.toLocaleString("en-US");
  const run = useServerFn(runImportNow);
  const [running, setRunning] = useState<ImportSource | null>(null);

  async function runNow(source: ImportSource, label: string) {
    setRunning(source);
    try {
      const result = await run({ data: { source } });
      if (result.ok) toast.success(`${label} import finished`);
      else toast.error(result.error ?? "The import failed.");
    } catch {
      toast.error("The import could not be started. Try again.");
    }
    setRunning(null);
    void queryClient.invalidateQueries({ queryKey: importStatusQuery.queryKey });
    void queryClient.invalidateQueries({ queryKey: filterOptionsQuery.queryKey });
  }

  return (
    <section aria-labelledby="sources-heading" className="min-w-0 rounded-lg border border-border bg-background">
      <div className="border-b border-border px-4 py-3">
        <h2 id="sources-heading" className="text-subtitle">
          Data sources
        </h2>
        <p className="text-muted-foreground">Admins only. Every importer runs on a schedule; you can also run one now.</p>
      </div>
      <ul className="divide-y divide-border">
        {DATA_SOURCES.map((source) => {
          const last = runs.find((r) => r.source === source.id);
          return (
            <li
              key={source.id}
              data-testid={`source-${source.id}`}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3"
            >
              <div className="min-w-0">
                <span className="font-medium">{source.label}</span>
                {yc && source.id === "yc" ? (
                  <p data-testid="yc-completeness" className="mt-0.5 text-caption">
                    {count(yc.stored)} companies stored,{" "}
                    {yc.dataset_total === null
                      ? "dataset total not checked yet"
                      : `${count(yc.dataset_total)} in the YC dataset`}
                  </p>
                ) : null}
                {yc && source.id === "yc_enrich" ? (
                  <p data-testid="yc-enriched" className="mt-0.5 text-caption">
                    {count(yc.enriched)} of {count(yc.stored)} enriched
                    {yc.failed > 0 ? `, ${count(yc.failed)} pages could not be read` : ""}
                  </p>
                ) : null}
                {last?.started_at ? (
                  <div className="mt-0.5 flex flex-wrap gap-x-4 gap-y-0.5 text-caption text-muted-foreground">
                    <span>
                      {last.finished_at
                        ? `Last run ${formatDistanceToNow(new Date(last.finished_at), { addSuffix: true })}`
                        : "Running now"}
                    </span>
                    <span>
                      {last.rows_inserted.toLocaleString("en-US")} added, {last.rows_updated.toLocaleString("en-US")}{" "}
                      updated
                    </span>
                    {last.note ? <span>{last.note}</span> : null}
                  </div>
                ) : (
                  <p className="mt-0.5 text-caption text-muted-foreground">Never run</p>
                )}
                {last?.error ? (
                  <p role="alert" className="mt-0.5 break-words text-caption text-destructive">
                    {last.error}
                  </p>
                ) : null}
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={running !== null}
                aria-label={`Run ${source.label} now`}
                onClick={() => runNow(source.id, source.label)}
              >
                {running === source.id ? "Running" : "Run now"}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
