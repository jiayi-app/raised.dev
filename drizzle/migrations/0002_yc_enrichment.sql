alter table public.companies
  add column yc_url text,
  add column top_company boolean,
  add column women_founded boolean,
  add column black_founded boolean,
  add column hispanic_latino_founded boolean,
  add column nonprofit boolean,
  add column founders jsonb,
  add column year_founded integer,
  add column linkedin_url text,
  add column twitter_url text,
  add column github_url text,
  add column crunchbase_url text,
  add column facebook_url text,
  add column open_jobs integer,
  add column primary_partner text,
  add column enriched_at timestamptz,
  add column enrich_checked_at timestamptz,
  add column enrich_error text;

alter table public.import_runs add column details jsonb;

update public.companies
set yc_url = coalesce(investor_sources->>'Y Combinator', 'https://www.ycombinator.com/companies/' || slug)
where sources @> array['yc'];

create index companies_top_company_idx on public.companies (slug) where top_company;
create index companies_women_founded_idx on public.companies (slug) where women_founded;
create index companies_black_founded_idx on public.companies (slug) where black_founded;
create index companies_hispanic_latino_founded_idx on public.companies (slug) where hispanic_latino_founded;
create index companies_nonprofit_idx on public.companies (slug) where nonprofit;
create index companies_year_founded_idx on public.companies (year_founded) where year_founded is not null;
create index companies_open_jobs_idx on public.companies (open_jobs) where open_jobs > 0;
create index companies_enrich_queue_idx on public.companies (enrich_checked_at nulls first, slug) where yc_url is not null;
create index companies_has_founders_idx on public.companies (launched_at desc nulls last, slug) where founders is not null;

-- YC import: also keeps the YC page link ------------------------------------------------
create or replace function public.import_yc_companies(p_rows jsonb)
returns json language sql set search_path = public as $$
  with up as (
    insert into companies (slug, name, website, domain, one_liner, long_description, logo_url, investors,
      investor_sources, sources, yc_batch, yc_batch_original, industries, tags, status, stage, team_size,
      locations, country, regions, is_hiring, launched_at, source, source_url, yc_url, updated_at)
    select r.slug, r.name, r.website, r.domain, r.one_liner, r.long_description, r.logo_url, coalesce(r.investors, '{}'),
      case when r.source_url is null then '{}'::jsonb else jsonb_build_object('Y Combinator', r.source_url) end,
      array['yc'], r.yc_batch, r.yc_batch_original, coalesce(r.industries, '{}'), coalesce(r.tags, '{}'),
      coalesce(r.status, 'Active'), r.stage, r.team_size, coalesce(r.locations, '{}'), r.country,
      coalesce(r.regions, '{}'), coalesce(r.is_hiring, false), r.launched_at, 'yc', r.source_url,
      coalesce(r.source_url, 'https://www.ycombinator.com/companies/' || r.slug), now()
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
      source = excluded.source, source_url = excluded.source_url, yc_url = excluded.yc_url, updated_at = now()
    where row(companies.name, companies.website, companies.domain, companies.one_liner, companies.long_description,
              companies.logo_url, companies.yc_batch, companies.yc_batch_original, companies.industries, companies.tags,
              companies.status, companies.stage, companies.team_size, companies.locations, companies.country,
              companies.regions, companies.is_hiring, companies.launched_at, companies.source, companies.source_url,
              companies.yc_url)
          is distinct from
          row(excluded.name, excluded.website, excluded.domain, excluded.one_liner, excluded.long_description,
              excluded.logo_url, excluded.yc_batch, excluded.yc_batch_original, excluded.industries, excluded.tags,
              excluded.status, excluded.stage, excluded.team_size, excluded.locations, excluded.country,
              excluded.regions, excluded.is_hiring, excluded.launched_at, excluded.source, excluded.source_url,
              excluded.yc_url)
       or not (companies.investors @> excluded.investors)
       or not (companies.sources @> array['yc'])
       or not (companies.investor_sources @> excluded.investor_sources)
    returning (xmax = 0) as inserted
  )
  select json_build_object('inserted', count(*) filter (where inserted), 'updated', count(*) filter (where not inserted)) from up
$$;

-- YC lists (top, hiring, founder background, nonprofit) become flags on YC companies.
-- A list that is missing or empty says nothing, so its flag is left as it is.
create or replace function public.apply_yc_flags(p jsonb)
returns json language plpgsql set search_path = public as $$
declare
  v_flag text;
  v_slugs text[];
  v_changed bigint;
  v_out jsonb := '{}'::jsonb;
begin
  foreach v_flag in array array['top_company', 'women_founded', 'black_founded', 'hispanic_latino_founded', 'nonprofit', 'is_hiring'] loop
    if not (p ? v_flag) or jsonb_typeof(p->v_flag) <> 'array' or jsonb_array_length(p->v_flag) = 0 then
      continue;
    end if;
    v_slugs := array(select jsonb_array_elements_text(p->v_flag));
    execute format(
      'update companies set %1$I = (slug = any($1)), updated_at = now() where sources @> array[''yc''] and %1$I is distinct from (slug = any($1))',
      v_flag) using v_slugs;
    get diagnostics v_changed = row_count;
    v_out := v_out || jsonb_build_object(v_flag, v_changed);
  end loop;
  return v_out::json;
end $$;

-- Saves what one enrichment run read from YC company pages.
create or replace function public.enrich_yc_apply(p_rows jsonb)
returns json language sql set search_path = public as $$
  with r as (
    select * from jsonb_to_recordset(p_rows) as r(slug text, ok boolean, error text, founders jsonb,
      year_founded integer, linkedin_url text, twitter_url text, github_url text, crunchbase_url text,
      facebook_url text, open_jobs integer, primary_partner text)
  ), up as (
    update companies c set
      founders = case when r.ok then r.founders else c.founders end,
      year_founded = case when r.ok then r.year_founded else c.year_founded end,
      linkedin_url = case when r.ok then r.linkedin_url else c.linkedin_url end,
      twitter_url = case when r.ok then r.twitter_url else c.twitter_url end,
      github_url = case when r.ok then r.github_url else c.github_url end,
      crunchbase_url = case when r.ok then r.crunchbase_url else c.crunchbase_url end,
      facebook_url = case when r.ok then r.facebook_url else c.facebook_url end,
      open_jobs = case when r.ok then r.open_jobs else c.open_jobs end,
      primary_partner = case when r.ok then r.primary_partner else c.primary_partner end,
      enriched_at = case when r.ok then now() else c.enriched_at end,
      enrich_checked_at = now(),
      enrich_error = case when r.ok then null else left(coalesce(r.error, 'Unknown error'), 300) end,
      updated_at = case when r.ok then now() else c.updated_at end
    from r
    where c.slug = r.slug and c.sources @> array['yc']
    returning r.ok as ok
  )
  select json_build_object('enriched', count(*) filter (where ok), 'failed', count(*) filter (where not ok)) from up
$$;

create or replace function public.enrich_yc_progress()
returns json language sql stable set search_path = public as $$
  select json_build_object(
    'total', count(*),
    'enriched', count(*) filter (where enriched_at is not null),
    'failed', count(*) filter (where enriched_at is null and enrich_checked_at is not null),
    'waiting', count(*) filter (where yc_url is not null and enrich_checked_at is null),
    'due', count(*) filter (where yc_url is not null and (enrich_checked_at is null or enrich_checked_at < now() - interval '7 days')))
  from companies where sources @> array['yc']
$$;

-- API ----------------------------------------------------------------------------------
create or replace function public.company_json(c public.companies)
returns json language sql stable set search_path = public as $$
  select row_to_json(t) from (
    select c.id, c.slug, c.name, c.website, c.one_liner, c.long_description, c.logo_url,
      c.investors, c.investor_sources, c.yc_batch, c.yc_batch_original, c.yc_url, c.top_company,
      c.a16z_speedrun_cohort, c.industries, c.tags, c.status, c.stage, c.team_size, c.year_founded,
      c.locations, c.country, c.regions, c.hq_state, c.is_hiring, c.open_jobs, c.launched_at,
      c.founders, c.primary_partner, c.linkedin_url, c.twitter_url, c.github_url, c.crunchbase_url, c.facebook_url,
      c.women_founded, c.black_founded, c.hispanic_latino_founded, c.nonprofit,
      c.last_raise_date, c.last_raise_amount, c.raises, c.industry_group, c.sec_cik,
      c.sources, c.source, c.source_url, c.enriched_at, c.updated_at
  ) t
$$;

create or replace function public.api_list_companies(p jsonb)
returns json language plpgsql stable set search_path = public as $$
declare
  v_where text := 'true';
  v_order text;
  v_flag text;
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
  foreach v_flag in array array['top_company', 'women_founded', 'black_founded', 'hispanic_latino_founded', 'nonprofit'] loop
    if p ? v_flag then
      v_where := v_where || format(' and c.%1$I = ($1->>%1$L)::boolean', v_flag);
    end if;
  end loop;
  if p ? 'has_open_jobs' then
    v_where := v_where || case when (p->>'has_open_jobs')::boolean then ' and c.open_jobs > 0' else ' and c.open_jobs = 0' end;
  end if;
  if p ? 'founder' then
    v_where := v_where || ' and c.founders is not null and exists (select 1 from jsonb_array_elements(c.founders) f where position(lower($1->>''founder'') in lower(f->>''name'')) > 0)';
  end if;
  if p ? 'year_founded_min' then
    v_where := v_where || ' and c.year_founded >= ($1->>''year_founded_min'')::integer';
  end if;
  if p ? 'year_founded_max' then
    v_where := v_where || ' and c.year_founded <= ($1->>''year_founded_max'')::integer';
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

create or replace function public.api_list_founders(p jsonb)
returns json language plpgsql stable set search_path = public as $$
declare
  v_where text := 'c.founders is not null';
  v_limit integer := coalesce((p->>'limit')::integer, 25);
  v_offset integer := coalesce((p->>'offset')::integer, 0);
  v_from text := ' from companies c cross join lateral jsonb_array_elements(c.founders) with ordinality as f(value, ord) where ';
  v_total bigint;
  v_data json;
begin
  if p ? 'q' then
    v_where := v_where || ' and position(lower($1->>''q'') in lower(f.value->>''name'')) > 0';
  end if;
  if p ? 'batch' then
    v_where := v_where || ' and c.yc_batch = any(array(select jsonb_array_elements_text($1->''batch'')))';
  end if;
  if p ? 'industry' then
    v_where := v_where || ' and c.industries && array(select jsonb_array_elements_text($1->''industry''))';
  end if;

  execute 'select count(*)' || v_from || v_where into v_total using p;
  execute 'select coalesce(json_agg(s.j), ''[]''::json) from (select json_build_object('
    || '''name'', f.value->>''name'', ''title'', f.value->>''title'', ''bio'', f.value->>''bio'', '
    || '''linkedin_url'', f.value->>''linkedin_url'', ''twitter_url'', f.value->>''twitter_url'', '
    || '''company'', json_build_object(''slug'', c.slug, ''name'', c.name, ''one_liner'', c.one_liner, '
    || '''website'', c.website, ''yc_batch'', c.yc_batch, ''yc_url'', c.yc_url, ''industries'', c.industries, ''status'', c.status)) as j'
    || v_from || v_where || ' order by c.launched_at desc nulls last, c.slug asc, f.ord asc limit $2 offset $3) s'
    into v_data using p, v_limit, v_offset;

  return json_build_object('data', v_data, 'total', v_total);
end $$;

revoke execute on function public.apply_yc_flags(jsonb) from public, anon, authenticated;
revoke execute on function public.enrich_yc_apply(jsonb) from public, anon, authenticated;
revoke execute on function public.enrich_yc_progress() from public, anon, authenticated;
revoke execute on function public.api_list_founders(jsonb) from public, anon, authenticated;
revoke execute on function public.import_yc_companies(jsonb) from public, anon, authenticated;
grant execute on function public.apply_yc_flags(jsonb) to service_role;
grant execute on function public.enrich_yc_apply(jsonb) to service_role;
grant execute on function public.enrich_yc_progress() to service_role;
grant execute on function public.api_list_founders(jsonb) to service_role;
grant execute on function public.import_yc_companies(jsonb) to service_role;