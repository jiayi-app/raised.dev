import { useSuspenseQuery } from "@tanstack/react-query";
import { RATE_LIMIT_PER_DAY, RATE_LIMIT_PER_MINUTE } from "@/lib/backed/limits";
import { usageQuery } from "@/lib/backed/queries";

export function Usage() {
  const { data } = useSuspenseQuery(usageQuery);
  const tiles = [
    { label: "Requests today", value: data.today, testId: "usage-today" },
    { label: "Requests this month", value: data.thisMonth, testId: "usage-month" },
  ];
  return (
    <section aria-labelledby="usage-heading" className="rounded-lg border border-border bg-background">
      <div className="border-b border-border px-4 py-3">
        <h2 id="usage-heading" className="text-subtitle">
          Usage
        </h2>
        <p className="text-muted-foreground">
          All your keys combined, counted in UTC. Each key allows {RATE_LIMIT_PER_MINUTE} requests per minute and{" "}
          {RATE_LIMIT_PER_DAY.toLocaleString("en-US")} per day.
        </p>
      </div>
      <dl className="grid grid-cols-2 divide-x divide-border">
        {tiles.map((tile) => (
          <div key={tile.label} className="px-4 py-4">
            <dt className="text-caption text-muted-foreground">{tile.label}</dt>
            <dd data-testid={tile.testId} className="mt-1 text-title tabular-nums">
              {tile.value.toLocaleString("en-US")}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
