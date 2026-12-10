-- Roles ---------------------------------------------------------------
create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read their own roles" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- Companies -----------------------------------------------------------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  website text,
  domain text,
  one_liner text,
  long_description text,
  logo_url text,
  investors text[] not null default '{}',
  yc_batch text,
  yc_batch_original text,
  industries text[] not null default '{}',
  tags text[] not null default '{}',
  status text not null default 'Active' check (status in ('Active', 'Acquired', 'Public', 'Inactive')),
  stage text,
  team_size integer,
  locations text[] not null default '{}',
  country text,
  regions text[] not null default '{}',
  is_hiring boolean not null default false,
  launched_at timestamptz,
  source text not null default 'yc',
  source_url text,
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(name, '')), 'A') ||
    setweight(to_tsvector('english', coalesce(one_liner, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(long_description, '')), 'C')
  ) stored
);
grant all on public.companies to service_role;
alter table public.companies enable row level security;
-- No policies on purpose: companies are served only through the API (service role).

create index companies_investors_idx on public.companies using gin (investors);
create index companies_industries_idx on public.companies using gin (industries);
create index companies_tags_idx on public.companies using gin (tags);
create index companies_locations_idx on public.companies using gin (locations);
create index companies_regions_idx on public.companies using gin (regions);
create index companies_search_idx on public.companies using gin (search);
create index companies_yc_batch_idx on public.companies (yc_batch);
create index companies_status_idx on public.companies (status);
create index companies_stage_idx on public.companies (stage);
create index companies_country_idx on public.companies (country);
create index companies_is_hiring_idx on public.companies (is_hiring);
create index companies_team_size_idx on public.companies (team_size);
create index companies_launched_at_idx on public.companies (launched_at desc nulls last);
create index companies_domain_idx on public.companies (domain);
create index companies_lower_name_idx on public.companies (lower(name));

-- API keys ------------------------------------------------------------
create table public.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  name text not null default 'Untitled key',
  key_hash text not null unique,
  last4 text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index api_keys_user_idx on public.api_keys (user_id, created_at desc);
grant select (id, user_id, name, last4, created_at, last_used_at, revoked_at) on public.api_keys to authenticated;
grant all on public.api_keys to service_role;
alter table public.api_keys enable row level security;
create policy "Users read their own keys" on public.api_keys
  for select to authenticated using (user_id = (select auth.uid()));

-- API usage -----------------------------------------------------------
create table public.api_usage (
  id bigint generated always as identity primary key,
  key_id uuid not null references public.api_keys(id) on delete cascade,
  user_id uuid not null,
  endpoint text not null,
  status integer not null,
  created_at timestamptz not null default now()
);
create index api_usage_key_idx on public.api_usage (key_id, created_at desc);
create index api_usage_user_idx on public.api_usage (user_id, created_at desc);
grant select on public.api_usage to authenticated;
grant all on public.api_usage to service_role;
alter table public.api_usage enable row level security;
create policy "Users read their own usage" on public.api_usage
  for select to authenticated using (user_id = (select auth.uid()));

-- Public counter for the landing page -----------------------------------
create or replace function public.public_company_count()
returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from public.companies
$$;
revoke execute on function public.public_company_count() from public;
grant execute on function public.public_company_count() to anon, authenticated, service_role;

-- API: key check, rate limit, logging -----------------------------------
create or replace function public.api_authenticate(p_key_hash text, p_endpoint text, p_per_minute integer, p_per_day integer)
returns json language plpgsql set search_path = public as $$
declare
  k record;
  v_min_count integer;
  v_min_oldest timestamptz;
  v_day_count integer;
  v_day_start timestamptz := date_trunc('day', now(), 'UTC');
  v_usage_id bigint;
begin
  select id, user_id, revoked_at into k from api_keys where key_hash = p_key_hash;
  if not found then
    return json_build_object('ok', false, 'code', 'invalid_api_key');
  end if;
  if k.revoked_at is not null then
    insert into api_usage (key_id, user_id, endpoint, status) values (k.id, k.user_id, p_endpoint, 401);
    return json_build_object('ok', false, 'code', 'revoked_api_key');
  end if;

  select count(*), min(created_at) into v_min_count, v_min_oldest
  from api_usage
  where key_id = k.id and created_at > now() - interval '60 seconds' and status <> 429;
  if v_min_count >= p_per_minute then
    insert into api_usage (key_id, user_id, endpoint, status) values (k.id, k.user_id, p_endpoint, 429);
    return json_build_object('ok', false, 'code', 'rate_limit_exceeded', 'scope', 'minute',
      'retry_after', greatest(1, ceil(extract(epoch from (v_min_oldest + interval '60 seconds' - now())))::integer));
  end if;

  select count(*) into v_day_count
  from api_usage
  where key_id = k.id and created_at >= v_day_start and status <> 429;
  if v_day_count >= p_per_day then
    insert into api_usage (key_id, user_id, endpoint, status) values (k.id, k.user_id, p_endpoint, 429);
    return json_build_object('ok', false, 'code', 'rate_limit_exceeded', 'scope', 'day',
      'retry_after', greatest(1, ceil(extract(epoch from (v_day_start + interval '1 day' - now())))::integer));
  end if;

  insert into api_usage (key_id, user_id, endpoint, status) values (k.id, k.user_id, p_endpoint, 200)
  returning id into v_usage_id;
  update api_keys set last_used_at = now() where id = k.id;
  return json_build_object('ok', true, 'usage_id', v_usage_id,
    'minute_remaining', p_per_minute - v_min_count - 1, 'day_remaining', p_per_day - v_day_count - 1);
end $$;

create or replace function public.api_finish(p_usage_id bigint, p_status integer)
returns void language sql set search_path = public as $$
  update api_usage set status = p_status where id = p_usage_id
$$;

-- API: company shape ----------------------------------------------------
create or replace function public.company_json(c public.companies)
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'id', c.id, 'slug', c.slug, 'name', c.name, 'website', c.website,
    'one_liner', c.one_liner, 'long_description', c.long_description, 'logo_url', c.logo_url,
    'investors', c.investors, 'yc_batch', c.yc_batch, 'yc_batch_original', c.yc_batch_original,
    'industries', c.industries, 'tags', c.tags, 'status', c.status, 'stage', c.stage,
    'team_size', c.team_size, 'locations', c.locations, 'country', c.country, 'regions', c.regions,
    'is_hiring', c.is_hiring, 'launched_at', c.launched_at, 'source', c.source,
    'source_url', c.source_url, 'updated_at', c.updated_at)
$$;

create or replace function public.api_get_company(p_slug text)
returns json language sql stable set search_path = public as $$
  select public.company_json(c) from companies c where c.slug = p_slug
$$;

create or replace function public.api_list_companies(p jsonb)
returns json language plpgsql stable set search_path = public as $$
declare
  v_where text := 'true';
  v_order text;
  v_limit integer := coalesce((p->>'limit')::integer, 25);
  v_offset integer := coalesce((p->>'offset')::integer, 0);
  v_total bigint;
  v_data json;
begin
  if p ? 'q' then
    v_where := v_where || ' and c.search @@ websearch_to_tsquery(''english'', $1->>''q'')';
  end if;
  if p ? 'investor' then
    v_where := v_where || ' and c.investors && array(select jsonb_array_elements_text($1->''investor''))';
  end if;
  if p ? 'industry' then
    v_where := v_where || ' and c.industries && array(select jsonb_array_elements_text($1->''industry''))';
  end if;
  if p ? 'tag' then
    v_where := v_where || ' and c.tags && array(select jsonb_array_elements_text($1->''tag''))';
  end if;
  if p ? 'region' then
    v_where := v_where || ' and c.regions && array(select jsonb_array_elements_text($1->''region''))';
  end if;
  if p ? 'batch' then
    v_where := v_where || ' and c.yc_batch = any(array(select jsonb_array_elements_text($1->''batch'')))';
  end if;
  if p ? 'country' then
    v_where := v_where || ' and c.country = any(array(select jsonb_array_elements_text($1->''country'')))';
  end if;
  if p ? 'status' then
    v_where := v_where || ' and c.status = any(array(select jsonb_array_elements_text($1->''status'')))';
  end if;
  if p ? 'stage' then
    v_where := v_where || ' and c.stage = any(array(select jsonb_array_elements_text($1->''stage'')))';
  end if;
  if p ? 'location' then
    v_where := v_where || ' and exists (select 1 from unnest(c.locations) l, jsonb_array_elements_text($1->''location'') v where position(lower(v) in lower(l)) > 0)';
  end if;
  if p ? 'hiring' then
    v_where := v_where || ' and c.is_hiring = ($1->>''hiring'')::boolean';
  end if;
  if p ? 'team_size_min' then
    v_where := v_where || ' and c.team_size >= ($1->>''team_size_min'')::integer';
  end if;
  if p ? 'team_size_max' then
    v_where := v_where || ' and c.team_size <= ($1->>''team_size_max'')::integer';
  end if;
  if p ? 'launched_after' then
    v_where := v_where || ' and c.launched_at >= ($1->>''launched_after'')::timestamptz';
  end if;
  if p ? 'launched_before' then
    v_where := v_where || ' and c.launched_at <= ($1->>''launched_before'')::timestamptz';
  end if;

  v_order := case p->>'sort'
    when 'name' then 'lower(c.name) asc, c.slug asc'
    when '-name' then 'lower(c.name) desc, c.slug asc'
    when 'team_size' then 'c.team_size asc nulls last, c.slug asc'
    when '-team_size' then 'c.team_size desc nulls last, c.slug asc'
    when 'launched_at' then 'c.launched_at asc nulls last, c.slug asc'
    when '-launched_at' then 'c.launched_at desc nulls last, c.slug asc'
    when 'relevance' then 'ts_rank(c.search, websearch_to_tsquery(''english'', $1->>''q'')) desc, c.launched_at desc nulls last, c.slug asc'
    else 'c.launched_at desc nulls last, c.slug asc'
  end;

  execute 'select count(*) from companies c where ' || v_where into v_total using p;
  execute 'select coalesce(json_agg(s.j), ''[]''::json) from (select public.company_json(c) as j from companies c where '
    || v_where || ' order by ' || v_order || ' limit $2 offset $3) s'
    into v_data using p, v_limit, v_offset;

  return json_build_object('data', v_data, 'total', v_total);
end $$;

-- API: filters and stats --------------------------------------------------
create or replace function public.api_filters()
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'investor', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                 from (select unnest(investors) v, count(*) n from companies group by 1) s),
    'batch', (select coalesce(json_agg(json_build_object('value', v, 'count', n)
                 order by coalesce(substring(v from '\d+$'), '0')::integer desc, position(left(v, 1) in 'WXSF') desc, v), '[]'::json)
              from (select yc_batch v, count(*) n from companies where yc_batch is not null group by 1) s),
    'industry', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                 from (select unnest(industries) v, count(*) n from companies group by 1) s),
    'country', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                from (select country v, count(*) n from companies where country is not null group by 1) s),
    'status', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
               from (select status v, count(*) n from companies group by 1) s),
    'stage', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
              from (select stage v, count(*) n from companies where stage is not null group by 1) s)
  )
$$;

create or replace function public.api_stats()
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'total', (select count(*) from companies),
    'hiring', (select count(*) from companies where is_hiring),
    'by_investor', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                    from (select unnest(investors) v, count(*) n from companies group by 1) s),
    'by_batch', (select coalesce(json_agg(json_build_object('value', v, 'count', n)
                    order by coalesce(substring(v from '\d+$'), '0')::integer desc, position(left(v, 1) in 'WXSF') desc, v), '[]'::json)
                 from (select yc_batch v, count(*) n from companies where yc_batch is not null group by 1) s),
    'by_industry', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                    from (select unnest(industries) v, count(*) n from companies group by 1) s)
  )
$$;

-- Importers -------------------------------------------------------------
create or replace function public.upsert_companies(p_rows jsonb)
returns integer language plpgsql set search_path = public as $$
declare v_count integer;
begin
  insert into companies (slug, name, website, domain, one_liner, long_description, logo_url, investors,
    yc_batch, yc_batch_original, industries, tags, status, stage, team_size, locations, country, regions,
    is_hiring, launched_at, source, source_url, updated_at)
  select r.slug, r.name, r.website, r.domain, r.one_liner, r.long_description, r.logo_url, coalesce(r.investors, '{}'),
    r.yc_batch, r.yc_batch_original, coalesce(r.industries, '{}'), coalesce(r.tags, '{}'), coalesce(r.status, 'Active'),
    r.stage, r.team_size, coalesce(r.locations, '{}'), r.country, coalesce(r.regions, '{}'),
    coalesce(r.is_hiring, false), r.launched_at, coalesce(r.source, 'yc'), r.source_url, now()
  from jsonb_to_recordset(p_rows) as r(slug text, name text, website text, domain text, one_liner text,
    long_description text, logo_url text, investors text[], yc_batch text, yc_batch_original text,
    industries text[], tags text[], status text, stage text, team_size integer, locations text[],
    country text, regions text[], is_hiring boolean, launched_at timestamptz, source text, source_url text)
  on conflict (slug) do update set
    name = excluded.name, website = excluded.website, domain = excluded.domain,
    one_liner = excluded.one_liner, long_description = excluded.long_description, logo_url = excluded.logo_url,
    investors = companies.investors || array(select i from unnest(excluded.investors) i where i <> all (companies.investors)),
    yc_batch = excluded.yc_batch, yc_batch_original = excluded.yc_batch_original,
    industries = excluded.industries, tags = excluded.tags, status = excluded.status, stage = excluded.stage,
    team_size = excluded.team_size, locations = excluded.locations, country = excluded.country,
    regions = excluded.regions, is_hiring = excluded.is_hiring, launched_at = excluded.launched_at,
    source = excluded.source, source_url = excluded.source_url, updated_at = now()
  where row(companies.name, companies.website, companies.domain, companies.one_liner, companies.long_description,
            companies.logo_url, companies.yc_batch, companies.yc_batch_original, companies.industries, companies.tags,
            companies.status, companies.stage, companies.team_size, companies.locations, companies.country,
            companies.regions, companies.is_hiring, companies.launched_at, companies.source, companies.source_url)
        is distinct from
        row(excluded.name, excluded.website, excluded.domain, excluded.one_liner, excluded.long_description,
            excluded.logo_url, excluded.yc_batch, excluded.yc_batch_original, excluded.industries, excluded.tags,
            excluded.status, excluded.stage, excluded.team_size, excluded.locations, excluded.country,
            excluded.regions, excluded.is_hiring, excluded.launched_at, excluded.source, excluded.source_url)
     or not (companies.investors @> excluded.investors);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create or replace function public.merge_portfolio(p_rows jsonb)
returns json language plpgsql set search_path = public as $$
declare
  r record;
  v_n integer;
  v_i integer;
  v_slug text;
  v_merged integer := 0;
  v_inserted integer := 0;
begin
  for r in
    select * from jsonb_to_recordset(p_rows) as x(name text, slug text, website text, domain text, one_liner text,
      investors text[], industries text[], country text, stage text, status text)
  loop
    if r.domain is not null then
      update companies c
        set investors = c.investors || array(select i from unnest(r.investors) i where i <> all (c.investors)),
            updated_at = now()
        where c.domain = r.domain;
    else
      update companies c
        set investors = c.investors || array(select i from unnest(r.investors) i where i <> all (c.investors)),
            updated_at = now()
        where c.domain is null and lower(c.name) = lower(r.name);
    end if;
    get diagnostics v_n = row_count;
    if v_n > 0 then
      v_merged := v_merged + 1;
      continue;
    end if;

    v_slug := r.slug;
    v_i := 1;
    while exists (select 1 from companies where slug = v_slug) loop
      v_i := v_i + 1;
      v_slug := r.slug || '-' || v_i;
    end loop;
    insert into companies (slug, name, website, domain, one_liner, investors, industries, country, stage, status, source)
    values (v_slug, r.name, r.website, r.domain, r.one_liner, coalesce(r.investors, '{}'), coalesce(r.industries, '{}'),
            r.country, r.stage, coalesce(r.status, 'Active'), 'csv');
    v_inserted := v_inserted + 1;
  end loop;
  return json_build_object('merged', v_merged, 'inserted', v_inserted);
end $$;

-- Server-only routines: nobody but the service role may call them.
revoke execute on function public.api_authenticate(text, text, integer, integer) from public, anon, authenticated;
revoke execute on function public.api_finish(bigint, integer) from public, anon, authenticated;
revoke execute on function public.company_json(public.companies) from public, anon, authenticated;
revoke execute on function public.api_get_company(text) from public, anon, authenticated;
revoke execute on function public.api_list_companies(jsonb) from public, anon, authenticated;
revoke execute on function public.api_filters() from public, anon, authenticated;
revoke execute on function public.api_stats() from public, anon, authenticated;
revoke execute on function public.upsert_companies(jsonb) from public, anon, authenticated;
revoke execute on function public.merge_portfolio(jsonb) from public, anon, authenticated;
grant execute on function public.api_authenticate(text, text, integer, integer) to service_role;
grant execute on function public.api_finish(bigint, integer) to service_role;
grant execute on function public.company_json(public.companies) to service_role;
grant execute on function public.api_get_company(text) to service_role;
grant execute on function public.api_list_companies(jsonb) to service_role;
grant execute on function public.api_filters() to service_role;
grant execute on function public.api_stats() to service_role;
grant execute on function public.upsert_companies(jsonb) to service_role;
grant execute on function public.merge_portfolio(jsonb) to service_role;