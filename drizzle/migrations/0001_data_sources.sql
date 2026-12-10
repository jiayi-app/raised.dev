-- Name normalisation used by every importer -------------------------------
create or replace function public.normalize_company_name(p text)
returns text language sql immutable as $$
  select case when stripped = '' then replace(cleaned, ' ', '') else replace(stripped, ' ', '') end
  from (
    select cleaned,
      btrim(regexp_replace(cleaned,
        '( (inc|incorporated|llc|ltd|limited|corp|corporation|co|company|pbc|plc|lp|llp))+$', '')) as stripped
    from (
      select btrim(regexp_replace(regexp_replace(lower(btrim(coalesce(p, ''))), '[.''’`]', '', 'g'),
        '[^[:alnum:]]+', ' ', 'g')) as cleaned
    ) a
  ) b
$$;

-- New company fields --------------------------------------------------------
alter table public.companies
  add column investor_sources jsonb not null default '{}'::jsonb,
  add column last_raise_date date,
  add column last_raise_amount bigint,
  add column raises jsonb not null default '[]'::jsonb,
  add column sec_cik text,
  add column industry_group text,
  add column hq_state text,
  add column sources text[] not null default '{}',
  add column a16z_speedrun_cohort text,
  add column name_norm text generated always as (public.normalize_company_name(name)) stored;

alter table public.companies drop constraint if exists companies_status_check;
alter table public.companies add constraint companies_status_check
  check (status in ('Active', 'Acquired', 'Public', 'Inactive', 'Unknown'));

update public.companies set sources = array[source] where sources = '{}';
update public.companies
  set investor_sources = jsonb_build_object('Y Combinator', source_url)
  where 'Y Combinator' = any (investors) and source_url is not null and source = 'yc';

create index companies_sources_idx on public.companies using gin (sources);
create index companies_last_raise_date_idx on public.companies (last_raise_date desc nulls last);
create index companies_last_raise_amount_idx on public.companies (last_raise_amount);
create index companies_hq_state_idx on public.companies (hq_state);
create index companies_sec_cik_idx on public.companies (sec_cik);
create index companies_industry_group_idx on public.companies (industry_group);
create index companies_name_norm_idx on public.companies (name_norm);

-- Import bookkeeping ----------------------------------------------------------
create table public.import_runs (
  id bigint generated always as identity primary key,
  source text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  rows_inserted integer not null default 0,
  rows_updated integer not null default 0,
  error text,
  note text
);
create index import_runs_source_idx on public.import_runs (source, started_at desc);
grant all on public.import_runs to service_role;
alter table public.import_runs enable row level security;

create table public.form_d_filings (
  accession text primary key,
  cik text not null,
  issuer_name text,
  form text not null,
  filed_date date not null,
  status text not null default 'pending',
  attempts integer not null default 0,
  claimed_at timestamptz,
  processed_at timestamptz,
  error text
);
create index form_d_filings_status_idx on public.form_d_filings (status, filed_date);
grant all on public.form_d_filings to service_role;
alter table public.form_d_filings enable row level security;

create table public.form_d_days (
  day date primary key,
  listed_at timestamptz not null default now(),
  filings integer not null default 0,
  final boolean not null default false
);
grant all on public.form_d_days to service_role;
alter table public.form_d_days enable row level security;

-- YC importer: by slug, now reporting added and updated rows ------------------
create or replace function public.import_yc_companies(p_rows jsonb)
returns json language sql set search_path = public as $$
  with up as (
    insert into companies (slug, name, website, domain, one_liner, long_description, logo_url, investors,
      investor_sources, sources, yc_batch, yc_batch_original, industries, tags, status, stage, team_size,
      locations, country, regions, is_hiring, launched_at, source, source_url, updated_at)
    select r.slug, r.name, r.website, r.domain, r.one_liner, r.long_description, r.logo_url, coalesce(r.investors, '{}'),
      case when r.source_url is null then '{}'::jsonb else jsonb_build_object('Y Combinator', r.source_url) end,
      array['yc'], r.yc_batch, r.yc_batch_original, coalesce(r.industries, '{}'), coalesce(r.tags, '{}'),
      coalesce(r.status, 'Active'), r.stage, r.team_size, coalesce(r.locations, '{}'), r.country,
      coalesce(r.regions, '{}'), coalesce(r.is_hiring, false), r.launched_at, 'yc', r.source_url, now()
    from jsonb_to_recordset(p_rows) as r(slug text, name text, website text, domain text, one_liner text,
      long_description text, logo_url text, investors text[], yc_batch text, yc_batch_original text,
      industries text[], tags text[], status text, stage text, team_size integer, locations text[],
      country text, regions text[], is_hiring boolean, launched_at timestamptz, source text, source_url text)
    on conflict (slug) do update set
      name = excluded.name, website = excluded.website, domain = excluded.domain,
      one_liner = excluded.one_liner, long_description = excluded.long_description, logo_url = excluded.logo_url,
      investors = companies.investors || array(select i from unnest(excluded.investors) i where i <> all (companies.investors)),
      investor_sources = companies.investor_sources || excluded.investor_sources,
      sources = case when 'yc' = any (companies.sources) then companies.sources else companies.sources || 'yc'::text end,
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
       or not (companies.investors @> excluded.investors)
       or not (companies.sources @> array['yc'])
       or not (companies.investor_sources @> excluded.investor_sources)
    returning (xmax = 0) as inserted
  )
  select json_build_object('inserted', count(*) filter (where inserted), 'updated', count(*) filter (where not inserted)) from up
$$;
drop function if exists public.upsert_companies(jsonb);

-- Admin CSV merge: also records the source -------------------------------------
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
            sources = case when 'csv' = any (c.sources) then c.sources else c.sources || 'csv'::text end,
            updated_at = now()
        where c.domain = r.domain;
    else
      update companies c
        set investors = c.investors || array(select i from unnest(r.investors) i where i <> all (c.investors)),
            sources = case when 'csv' = any (c.sources) then c.sources else c.sources || 'csv'::text end,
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
    insert into companies (slug, name, website, domain, one_liner, investors, industries, country, stage, status, source, sources)
    values (v_slug, r.name, r.website, r.domain, r.one_liner, coalesce(r.investors, '{}'), coalesce(r.industries, '{}'),
            r.country, r.stage, coalesce(r.status, 'Active'), 'csv', array['csv']);
    v_inserted := v_inserted + 1;
  end loop;
  return json_build_object('merged', v_merged, 'inserted', v_inserted);
end $$;

-- Slug helper -------------------------------------------------------------------
create or replace function public.unique_company_slug(p_name text)
returns text language plpgsql set search_path = public as $$
declare
  v_base text := btrim(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g'), '-');
  v_slug text;
  v_i integer := 1;
begin
  if v_base = '' then v_base := 'company'; end if;
  v_slug := v_base;
  while exists (select 1 from companies where slug = v_slug) loop
    v_i := v_i + 1;
    v_slug := v_base || '-' || v_i;
  end loop;
  return v_slug;
end $$;

-- Investor list importers (a16z, a16z speedrun) ----------------------------------
create or replace function public.merge_source_companies(p_source text, p_investor text, p_rows jsonb)
returns json language plpgsql set search_path = public as $$
declare
  r record;
  v_norm text;
  v_id uuid;
  v_n integer;
  v_cand uuid;
  v_cand_domain text;
  v_before jsonb;
  v_after jsonb;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_skipped integer := 0;
begin
  for r in
    select * from jsonb_to_recordset(p_rows) as x(name text, website text, domain text, one_liner text,
      long_description text, logo_url text, industries text[], locations text[], team_size integer,
      cohort text, source_url text)
  loop
    v_norm := normalize_company_name(r.name);
    if v_norm = '' then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_id := null;

    -- The row this source already produced or merged into on an earlier run.
    select c.id into v_id from companies c
      where c.sources @> array[p_source] and c.name_norm = v_norm
        and (r.source_url is null or c.investor_sources ->> p_investor = r.source_url)
      order by c.id limit 1;

    if v_id is null and r.domain is not null then
      select count(*), (array_agg(c.id))[1] into v_n, v_cand from companies c where c.domain = r.domain;
      if v_n = 1 then v_id := v_cand; end if;
    end if;

    if v_id is null then
      select count(*), (array_agg(c.id))[1], (array_agg(c.domain))[1] into v_n, v_cand, v_cand_domain
        from companies c where c.name_norm = v_norm;
      -- Exactly one company with this name, and no sign that it is a different company.
      if v_n = 1 and (r.domain is null or v_cand_domain is null or v_cand_domain = r.domain) then
        v_id := v_cand;
      end if;
    end if;

    if v_id is not null then
      select to_jsonb(c) - 'updated_at' - 'search' into v_before from companies c where c.id = v_id;
      update companies c set
        investors = case when p_investor = any (c.investors) then c.investors else c.investors || p_investor end,
        investor_sources = case when r.source_url is null then c.investor_sources
                                else c.investor_sources || jsonb_build_object(p_investor, r.source_url) end,
        sources = case when p_source = any (c.sources) then c.sources else c.sources || p_source end,
        website = coalesce(c.website, r.website),
        domain = coalesce(c.domain, r.domain),
        one_liner = coalesce(c.one_liner, r.one_liner),
        long_description = coalesce(c.long_description, r.long_description),
        logo_url = coalesce(c.logo_url, r.logo_url),
        industries = case when cardinality(c.industries) = 0 then coalesce(r.industries, '{}') else c.industries end,
        locations = case when cardinality(c.locations) = 0 then coalesce(r.locations, '{}') else c.locations end,
        team_size = coalesce(c.team_size, r.team_size),
        a16z_speedrun_cohort = coalesce(r.cohort, c.a16z_speedrun_cohort)
      where c.id = v_id;
      select to_jsonb(c) - 'updated_at' - 'search' into v_after from companies c where c.id = v_id;
      if v_before is distinct from v_after then
        update companies set updated_at = now() where id = v_id;
        v_updated := v_updated + 1;
      end if;
    else
      insert into companies (slug, name, website, domain, one_liner, long_description, logo_url, investors,
        investor_sources, sources, industries, locations, team_size, status, source, source_url, a16z_speedrun_cohort)
      values (unique_company_slug(r.name), btrim(r.name), r.website, r.domain, r.one_liner, r.long_description, r.logo_url,
        array[p_investor],
        case when r.source_url is null then '{}'::jsonb else jsonb_build_object(p_investor, r.source_url) end,
        array[p_source], coalesce(r.industries, '{}'), coalesce(r.locations, '{}'), r.team_size, 'Unknown',
        p_source, r.source_url, r.cohort);
      v_inserted := v_inserted + 1;
    end if;
  end loop;
  return json_build_object('inserted', v_inserted, 'updated', v_updated, 'skipped', v_skipped);
end $$;

-- SEC Form D work list -----------------------------------------------------------
create or replace function public.form_d_claim(p_limit integer)
returns table (accession text, cik text, form text, filed_date date)
language sql set search_path = public as $$
  with picked as (
    select f.accession from form_d_filings f
    where f.status = 'pending' or (f.status = 'processing' and f.claimed_at < now() - interval '10 minutes')
    order by f.filed_date, f.accession
    limit p_limit
    for update skip locked
  )
  update form_d_filings f
    set status = 'processing', claimed_at = now(), attempts = f.attempts + 1
    from picked where f.accession = picked.accession
    returning f.accession, f.cik, f.form, f.filed_date
$$;

create or replace function public.form_d_apply(p_rows jsonb)
returns json language plpgsql set search_path = public as $$
declare
  r record;
  v_id uuid;
  v_n integer;
  v_cand uuid;
  v_cand_cik text;
  v_raise jsonb;
  v_raises jsonb;
  v_inserted integer := 0;
  v_updated integer := 0;
  v_funds integer := 0;
  v_errors integer := 0;
  v_us constant text[] := array['AL','AK','AZ','AR','CA','CO','CT','DE','DC','FL','GA','HI','ID','IL','IN','IA','KS','KY',
    'LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM','NY','NC','ND','OH','OK','OR','PA','RI','SC',
    'SD','TN','TX','UT','VT','VA','WA','WV','WI','WY'];
begin
  for r in
    select * from jsonb_to_recordset(p_rows) as x(accession text, outcome text, error text, cik text, name text,
      state text, industry_group text, amount_offered bigint, amount_sold bigint, date_of_first_sale date,
      filed_date date, sec_url text, form text)
  loop
    if r.outcome = 'fund' then
      update form_d_filings set status = 'skipped_fund', processed_at = now(), error = null where accession = r.accession;
      v_funds := v_funds + 1;
      continue;
    elsif r.outcome = 'retry' then
      update form_d_filings
        set status = case when attempts >= 5 then 'error' else 'pending' end, error = r.error
        where accession = r.accession;
      continue;
    elsif r.outcome <> 'company' or normalize_company_name(r.name) = '' then
      update form_d_filings set status = 'error', processed_at = now(), error = coalesce(r.error, 'Unreadable filing')
        where accession = r.accession;
      v_errors := v_errors + 1;
      continue;
    end if;

    v_raise := jsonb_build_object('date', r.filed_date, 'amount_sold', r.amount_sold, 'amount_offered', r.amount_offered,
      'sec_url', r.sec_url, 'form', r.form, 'date_of_first_sale', r.date_of_first_sale);

    v_id := null;
    select c.id into v_id from companies c where c.sec_cik = r.cik order by c.id limit 1;
    if v_id is null then
      select count(*), (array_agg(c.id))[1], (array_agg(c.sec_cik))[1] into v_n, v_cand, v_cand_cik
        from companies c where c.name_norm = normalize_company_name(r.name);
      if v_n = 1 and v_cand_cik is null then v_id := v_cand; end if;
    end if;

    if v_id is not null then
      select c.raises into v_raises from companies c where c.id = v_id;
      if not exists (select 1 from jsonb_array_elements(v_raises) e where e ->> 'sec_url' = r.sec_url) then
        select jsonb_agg(e order by e ->> 'date' desc, e ->> 'sec_url' desc) into v_raises
          from jsonb_array_elements(v_raises || jsonb_build_array(v_raise)) e;
        update companies c set
          raises = v_raises,
          last_raise_date = (v_raises -> 0 ->> 'date')::date,
          last_raise_amount = (v_raises -> 0 ->> 'amount_sold')::bigint,
          sec_cik = coalesce(c.sec_cik, r.cik),
          industry_group = case when (v_raises -> 0 ->> 'sec_url') = r.sec_url
                                then coalesce(r.industry_group, c.industry_group) else coalesce(c.industry_group, r.industry_group) end,
          hq_state = case when (v_raises -> 0 ->> 'sec_url') = r.sec_url
                          then coalesce(r.state, c.hq_state) else coalesce(c.hq_state, r.state) end,
          sources = case when 'sec_form_d' = any (c.sources) then c.sources else c.sources || 'sec_form_d'::text end,
          updated_at = now()
        where c.id = v_id;
        v_updated := v_updated + 1;
      end if;
    else
      insert into companies (slug, name, status, source, source_url, sources, sec_cik, industry_group, hq_state,
        country, raises, last_raise_date, last_raise_amount)
      values (unique_company_slug(r.name), btrim(r.name), 'Unknown', 'sec_form_d', r.sec_url, array['sec_form_d'],
        r.cik, r.industry_group, r.state, case when r.state = any (v_us) then 'United States' end,
        jsonb_build_array(v_raise), r.filed_date, r.amount_sold);
      v_inserted := v_inserted + 1;
    end if;
    update form_d_filings set status = 'done', processed_at = now(), error = null where accession = r.accession;
  end loop;
  return json_build_object('inserted', v_inserted, 'updated', v_updated, 'funds', v_funds, 'errors', v_errors);
end $$;

-- API: company shape and filters -------------------------------------------------
create or replace function public.company_json(c public.companies)
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'id', c.id, 'slug', c.slug, 'name', c.name, 'website', c.website,
    'one_liner', c.one_liner, 'long_description', c.long_description, 'logo_url', c.logo_url,
    'investors', c.investors, 'investor_sources', c.investor_sources,
    'yc_batch', c.yc_batch, 'yc_batch_original', c.yc_batch_original,
    'a16z_speedrun_cohort', c.a16z_speedrun_cohort,
    'industries', c.industries, 'tags', c.tags, 'status', c.status, 'stage', c.stage,
    'team_size', c.team_size, 'locations', c.locations, 'country', c.country, 'regions', c.regions,
    'hq_state', c.hq_state, 'is_hiring', c.is_hiring, 'launched_at', c.launched_at,
    'last_raise_date', c.last_raise_date, 'last_raise_amount', c.last_raise_amount, 'raises', c.raises,
    'industry_group', c.industry_group, 'sec_cik', c.sec_cik,
    'sources', c.sources, 'source', c.source, 'source_url', c.source_url, 'updated_at', c.updated_at)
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
  if p ? 'source' then
    v_where := v_where || ' and c.sources && array(select jsonb_array_elements_text($1->''source''))';
  end if;
  if p ? 'batch' then
    v_where := v_where || ' and c.yc_batch = any(array(select jsonb_array_elements_text($1->''batch'')))';
  end if;
  if p ? 'country' then
    v_where := v_where || ' and c.country = any(array(select jsonb_array_elements_text($1->''country'')))';
  end if;
  if p ? 'hq_state' then
    v_where := v_where || ' and c.hq_state = any(array(select jsonb_array_elements_text($1->''hq_state'')))';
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
  if p ? 'raised_after' then
    v_where := v_where || ' and c.last_raise_date >= ($1->>''raised_after'')::date';
  end if;
  if p ? 'raised_before' then
    v_where := v_where || ' and c.last_raise_date <= ($1->>''raised_before'')::date';
  end if;
  if p ? 'raised_min' then
    v_where := v_where || ' and c.last_raise_amount >= ($1->>''raised_min'')::bigint';
  end if;
  if p ? 'raised_max' then
    v_where := v_where || ' and c.last_raise_amount <= ($1->>''raised_max'')::bigint';
  end if;

  v_order := case p->>'sort'
    when 'name' then 'lower(c.name) asc, c.slug asc'
    when '-name' then 'lower(c.name) desc, c.slug asc'
    when 'team_size' then 'c.team_size asc nulls last, c.slug asc'
    when '-team_size' then 'c.team_size desc nulls last, c.slug asc'
    when 'launched_at' then 'c.launched_at asc nulls last, c.slug asc'
    when '-launched_at' then 'c.launched_at desc nulls last, c.slug asc'
    when 'last_raise_date' then 'c.last_raise_date desc nulls last, c.slug asc'
    when '-last_raise_date' then 'c.last_raise_date desc nulls last, c.slug asc'
    when '+last_raise_date' then 'c.last_raise_date asc nulls last, c.slug asc'
    when 'relevance' then 'ts_rank(c.search, websearch_to_tsquery(''english'', $1->>''q'')) desc, c.launched_at desc nulls last, c.slug asc'
    else 'c.launched_at desc nulls last, c.slug asc'
  end;

  execute 'select count(*) from companies c where ' || v_where into v_total using p;
  execute 'select coalesce(json_agg(s.j), ''[]''::json) from (select public.company_json(c) as j from companies c where '
    || v_where || ' order by ' || v_order || ' limit $2 offset $3) s'
    into v_data using p, v_limit, v_offset;

  return json_build_object('data', v_data, 'total', v_total);
end $$;

create or replace function public.api_filters()
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'investor', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                 from (select unnest(investors) v, count(*) n from companies group by 1) s),
    'source', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
               from (select unnest(sources) v, count(*) n from companies group by 1) s),
    'batch', (select coalesce(json_agg(json_build_object('value', v, 'count', n)
                 order by coalesce(substring(v from '\d+$'), '0')::integer desc, position(left(v, 1) in 'WXSF') desc, v), '[]'::json)
              from (select yc_batch v, count(*) n from companies where yc_batch is not null group by 1) s),
    'industry', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                 from (select unnest(industries) v, count(*) n from companies group by 1) s),
    'country', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                from (select country v, count(*) n from companies where country is not null group by 1) s),
    'hq_state', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                 from (select hq_state v, count(*) n from companies where hq_state is not null group by 1) s),
    'status', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
               from (select status v, count(*) n from companies group by 1) s),
    'stage', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
              from (select stage v, count(*) n from companies where stage is not null group by 1) s),
    'raised', json_build_object(
      'last_30_days', (select count(*) from companies where last_raise_date >= current_date - 30),
      'last_90_days', (select count(*) from companies where last_raise_date >= current_date - 90))
  )
$$;

create or replace function public.api_stats()
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'total', (select count(*) from companies),
    'hiring', (select count(*) from companies where is_hiring),
    'raised', json_build_object(
      'last_30_days', (select count(*) from companies where last_raise_date >= current_date - 30),
      'last_90_days', (select count(*) from companies where last_raise_date >= current_date - 90)),
    'by_investor', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                    from (select unnest(investors) v, count(*) n from companies group by 1) s),
    'by_source', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                  from (select unnest(sources) v, count(*) n from companies group by 1) s),
    'by_batch', (select coalesce(json_agg(json_build_object('value', v, 'count', n)
                    order by coalesce(substring(v from '\d+$'), '0')::integer desc, position(left(v, 1) in 'WXSF') desc, v), '[]'::json)
                 from (select yc_batch v, count(*) n from companies where yc_batch is not null group by 1) s),
    'by_industry', (select coalesce(json_agg(json_build_object('value', v, 'count', n) order by n desc, v), '[]'::json)
                    from (select unnest(industries) v, count(*) n from companies group by 1) s)
  )
$$;

-- Landing page counters -------------------------------------------------------------
create or replace function public.public_source_counts()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'total', count(*),
    'yc', count(*) filter (where sources @> array['yc']),
    'a16z', count(*) filter (where sources @> array['a16z']),
    'a16z_speedrun', count(*) filter (where sources @> array['a16z_speedrun']),
    'sec_recent', count(*) filter (where last_raise_date >= current_date - 90))
  from companies
$$;
revoke execute on function public.public_source_counts() from public;
grant execute on function public.public_source_counts() to anon, authenticated, service_role;
comment on function public.public_company_count() is 'DEPRECATED: replaced by public_source_counts';

-- Server-only routines ---------------------------------------------------------------
revoke execute on function public.import_yc_companies(jsonb) from public, anon, authenticated;
revoke execute on function public.merge_source_companies(text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.unique_company_slug(text) from public, anon, authenticated;
revoke execute on function public.form_d_claim(integer) from public, anon, authenticated;
revoke execute on function public.form_d_apply(jsonb) from public, anon, authenticated;
grant execute on function public.import_yc_companies(jsonb) to service_role;
grant execute on function public.merge_source_companies(text, text, jsonb) to service_role;
grant execute on function public.unique_company_slug(text) to service_role;
grant execute on function public.form_d_claim(integer) to service_role;
grant execute on function public.form_d_apply(jsonb) to service_role;