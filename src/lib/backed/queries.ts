import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getCompanyCounts, getFilterOptions, getImportStatus } from "@/lib/backed.functions";

export const companyCountsQuery = queryOptions({
  queryKey: ["company-counts"],
  queryFn: () => getCompanyCounts(),
  staleTime: 5 * 60_000,
});

export const apiKeysQuery = queryOptions({
  queryKey: ["api-keys"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("api_keys")
      .select("id, name, last4, created_at, last_used_at, revoked_at")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data;
  },
});

async function countUsageSince(since: Date): Promise<number> {
  const { count, error } = await supabase
    .from("api_usage")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since.toISOString());
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/** Requests made with the signed-in user's keys, counted in UTC like the daily rate limit. */
export const usageQuery = queryOptions({
  queryKey: ["api-usage"],
  queryFn: async () => {
    const now = new Date();
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const [today, thisMonth] = await Promise.all([countUsageSince(day), countUsageSince(month)]);
    return { today, thisMonth };
  },
});

export const filterOptionsQuery = queryOptions({
  queryKey: ["filter-options"],
  queryFn: () => getFilterOptions(),
  staleTime: 10 * 60_000,
});

/** Only decides whether the import section is shown; the server checks the role again on upload. */
export const isAdminQuery = queryOptions({
  queryKey: ["is-admin"],
  queryFn: async () => {
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return false;
    const { data } = await supabase.rpc("has_role", { _user_id: userData.user.id, _role: "admin" });
    return data === true;
  },
});

export const importStatusQuery = queryOptions({
  queryKey: ["import-status"],
  queryFn: () => getImportStatus(),
});
