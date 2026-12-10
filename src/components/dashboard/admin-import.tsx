import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { importPortfolioCsv, type CsvImportResult } from "@/lib/backed.functions";
import { PORTFOLIO_COLUMNS } from "@/lib/backed/normalize";
import { filterOptionsQuery } from "@/lib/backed/queries";

export function AdminImport() {
  const queryClient = useQueryClient();
  const upload = useServerFn(importPortfolioCsv);
  const fileInput = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<Extract<CsvImportResult, { ok: true }> | null>(null);

  const mutation = useMutation({
    mutationFn: async (file: File) => upload({ data: { csv: await file.text() } }),
    onSuccess: (response) => {
      if (!response.ok) {
        toast.error(response.error);
        return;
      }
      setResult(response);
      toast.success("Import finished");
      void queryClient.invalidateQueries({ queryKey: filterOptionsQuery.queryKey });
    },
    onError: () => toast.error("The file could not be imported. It may be too large."),
    onSettled: () => {
      if (fileInput.current) fileInput.current.value = "";
    },
  });

  return (
    <section aria-labelledby="import-heading" className="rounded-lg border border-border bg-background">
      <div className="border-b border-border px-4 py-3">
        <h2 id="import-heading" className="text-subtitle">
          Import investor portfolio
        </h2>
        <p className="text-muted-foreground">
          Admins only. Companies that match an existing website domain get the investor added instead of being
          duplicated.
        </p>
      </div>
      <div className="grid gap-3 px-4 py-4">
        <p>
          CSV columns: <code className="font-mono text-caption">{PORTFOLIO_COLUMNS.join(", ")}</code>. Separate several
          investors or industries in one cell with a semicolon.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            accept=".csv,text/csv"
            aria-label="CSV file"
            className="min-w-0 max-w-full text-muted-foreground file:mr-3 file:h-8 file:cursor-pointer file:rounded-md file:border file:border-solid file:border-input file:bg-background file:px-3 file:text-foreground"
          />
          <Button
            disabled={mutation.isPending}
            onClick={() => {
              const file = fileInput.current?.files?.[0];
              if (!file) {
                toast.error("Choose a CSV file first.");
                return;
              }
              mutation.mutate(file);
            }}
          >
            {mutation.isPending ? "Importing" : "Import CSV"}
          </Button>
        </div>
        {result ? (
          <div data-testid="import-result" className="rounded-md border border-border bg-muted px-3 py-2">
            <p>
              {result.inserted} added, {result.merged} merged into existing companies, {result.skipped.length} skipped.
            </p>
            {result.skipped.length > 0 ? (
              <ul className="mt-1 text-caption text-muted-foreground">
                {result.skipped.map((row) => (
                  <li key={row.line}>
                    Line {row.line}: {row.reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
