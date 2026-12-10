import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { API_KEY_PATTERN, sha256Hex } from "./keys";
import { RATE_LIMIT_PER_DAY, RATE_LIMIT_PER_MINUTE } from "./limits";
import { encodeCursor, parseCompanyQuery, parseFoundersQuery, type CompanyQuery } from "./query";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Expose-Headers": "Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining",
  "Access-Control-Max-Age": "86400",
};

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...CORS, ...headers },
  });
}

function fail(status: number, code: string, message: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}): Response {
  return json({ error: { code, message, ...extra } }, status, headers);
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS });
}

export function methodNotAllowed(): Response {
  return fail(405, "method_not_allowed", "Only GET requests are supported.", {}, { Allow: "GET, OPTIONS" });
}

type AuthResult =
  | { ok: true; usage_id: number; minute_remaining: number; day_remaining: number }
  | { ok: false; code: string; scope?: "minute" | "day"; retry_after?: number };

type Routed = { endpoint: string; run: (url: URL) => Promise<Response> };

function route(splat: string): Routed {
  const parts = splat.split("/").filter(Boolean);
  const [first, second] = parts;
  if (first === "companies" && parts.length === 1) {
    return { endpoint: "/v1/companies", run: (url) => list("api_list_companies", parseCompanyQuery(url.searchParams)) };
  }
  if (first === "founders" && parts.length === 1) {
    return { endpoint: "/v1/founders", run: (url) => list("api_list_founders", parseFoundersQuery(url.searchParams)) };
  }
  if (first === "companies" && second && parts.length === 2) {
    return { endpoint: "/v1/companies/{slug}", run: () => getCompany(decodeURIComponent(second)) };
  }
  if (first === "filters" && parts.length === 1) return { endpoint: "/v1/filters", run: () => rpcData("api_filters") };
  if (first === "stats" && parts.length === 1) return { endpoint: "/v1/stats", run: () => rpcData("api_stats") };
  return {
    endpoint: "unknown",
    run: async () => fail(404, "not_found", "No such endpoint. See the docs for the list of endpoints."),
  };
}

async function list(fn: "api_list_companies" | "api_list_founders", query: CompanyQuery): Promise<Response> {
  if (!query.ok) return fail(400, query.code, query.message);
  const { data, error } = await supabaseAdmin.rpc(fn, { p: query.params });
  if (error) throw error;
  const result = data as unknown as { data: unknown[]; total: number };
  const next = query.offset + result.data.length;
  return json({
    data: result.data,
    next_cursor: result.data.length > 0 && next < result.total ? encodeCursor(next) : null,
    total: result.total,
  });
}

async function getCompany(slug: string): Promise<Response> {
  const { data, error } = await supabaseAdmin.rpc("api_get_company", { p_slug: slug });
  if (error) throw error;
  if (!data) return fail(404, "not_found", `No company with the slug "${slug}".`);
  return json({ data });
}

async function rpcData(fn: "api_filters" | "api_stats"): Promise<Response> {
  const { data, error } = await supabaseAdmin.rpc(fn);
  if (error) throw error;
  return json({ data });
}

/** Handles every GET under /api/public/v1/: checks the key, applies rate limits, logs the request, answers in JSON. */
export async function handleV1(request: Request, splat: string): Promise<Response> {
  try {
    const header = request.headers.get("authorization") ?? "";
    const token = /^Bearer\s+(\S+)$/i.exec(header)?.[1];
    if (!token) {
      return fail(401, "missing_api_key", "Send your API key in the Authorization header: Bearer bk_...");
    }
    if (!API_KEY_PATTERN.test(token)) return fail(401, "invalid_api_key", "This API key is not valid.");

    const routed = route(splat);
    const { data: authData, error: authError } = await supabaseAdmin.rpc("api_authenticate", {
      p_key_hash: await sha256Hex(token),
      p_endpoint: routed.endpoint,
      p_per_minute: RATE_LIMIT_PER_MINUTE,
      p_per_day: RATE_LIMIT_PER_DAY,
    });
    if (authError) throw authError;
    const auth = authData as unknown as AuthResult;

    if (!auth.ok) {
      if (auth.code === "rate_limit_exceeded") {
        const retry = auth.retry_after ?? 60;
        const limit = auth.scope === "day" ? `${RATE_LIMIT_PER_DAY} requests per day` : `${RATE_LIMIT_PER_MINUTE} requests per minute`;
        return fail(429, "rate_limit_exceeded", `Rate limit of ${limit} reached. Retry in ${retry} seconds.`, { retry_after: retry }, { "Retry-After": String(retry) });
      }
      if (auth.code === "revoked_api_key") return fail(401, "revoked_api_key", "This API key has been revoked.");
      return fail(401, "invalid_api_key", "This API key is not valid.");
    }

    const rateHeaders = {
      "X-RateLimit-Limit": String(RATE_LIMIT_PER_MINUTE),
      "X-RateLimit-Remaining": String(Math.max(0, auth.minute_remaining)),
    };
    let response: Response;
    try {
      response = await routed.run(new URL(request.url));
    } catch (error) {
      console.error("[v1]", error);
      response = fail(500, "internal_error", "Something went wrong on our side. Try again.");
    }
    if (response.status !== 200) {
      await supabaseAdmin.rpc("api_finish", { p_usage_id: auth.usage_id, p_status: response.status });
    }
    for (const [name, value] of Object.entries(rateHeaders)) response.headers.set(name, value);
    return response;
  } catch (error) {
    console.error("[v1]", error);
    return fail(500, "internal_error", "Something went wrong on our side. Try again.");
  }
}
