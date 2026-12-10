alter table public.companies add column yc_id bigint;
create unique index companies_yc_id_idx on public.companies (yc_id) where yc_id is not null;

create or replace function public.import_yc_companies(p_rows jsonb)
returns json language plpgsql set search_path = public as $$
declare
  v_out json;
begin
  -- A company YC renamed keeps its row: the slug follows YC's.
  update companies c set slug = r.slug, updated_at = now()
  from jsonb_to_recordset(p_rows) as r(slug text, yc_id bigint)
  where r.yc_id is not null and c.yc_id = r.yc_id and c.slug <> r.slug
    and not exists (select 1 from companies x where x.slug = r.slug);

  with up as (
    insert into companies (slug, name, website, domain, one_liner, long_description, logo_url, investors,
      investor_sources, sources, yc_batch, yc_batch_original, industries, tags, status, stage, team_size,
      locations, country, regions, is_hiring, launched_at, source, source_url, yc_url, yc_id, updated_at)
    select r.slug, r.name, r.website, r.domain, r.one_liner, r.long_description, r.logo_url, coalesce(r.investors, '{}'),
      case when r.source_url is null then '{}'::jsonb else jsonb_build_object('Y Combinator', r.source_url) end,
      array['yc'], r.yc_batch, r.yc_batch_original, coalesce(r.industries, '{}'), coalesce(r.tags, '{}'),
      coalesce(r.status, 'Active'), r.stage, r.team_size, coalesce(r.locations, '{}'), r.country,
      coalesce(r.regions, '{}'), coalesce(r.is_hiring, false), r.launched_at, 'yc', r.source_url,
      coalesce(r.source_url, 'https://www.ycombinator.com/companies/' || r.slug), r.yc_id, now()
    from jsonb_to_recordset(p_rows) as r(slug text, name text, website text, domain text, one_liner text,
      long_description text, logo_url text, investors text[], yc_batch text, yc_batch_original text,
      industries text[], tags text[], status text, stage text, team_size integer, locations text[],
      country text, regions text[], is_hiring boolean, launched_at timestamptz, source text, source_url text,
      yc_id bigint)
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
      source = excluded.source, source_url = excluded.source_url, yc_url = excluded.yc_url,
      yc_id = excluded.yc_id, updated_at = now()
    where row(companies.name, companies.website, companies.domain, companies.one_liner, companies.long_description,
              companies.logo_url, companies.yc_batch, companies.yc_batch_original, companies.industries, companies.tags,
              companies.status, companies.stage, companies.team_size, companies.locations, companies.country,
              companies.regions, companies.is_hiring, companies.launched_at, companies.source, companies.source_url,
              companies.yc_url, companies.yc_id)
          is distinct from
          row(excluded.name, excluded.website, excluded.domain, excluded.one_liner, excluded.long_description,
              excluded.logo_url, excluded.yc_batch, excluded.yc_batch_original, excluded.industries, excluded.tags,
              excluded.status, excluded.stage, excluded.team_size, excluded.locations, excluded.country,
              excluded.regions, excluded.is_hiring, excluded.launched_at, excluded.source, excluded.source_url,
              excluded.yc_url, excluded.yc_id)
       or not (companies.investors @> excluded.investors)
       or not (companies.sources @> array['yc'])
       or not (companies.investor_sources @> excluded.investor_sources)
    returning (xmax = 0) as inserted
  )
  select json_build_object('inserted', count(*) filter (where inserted), 'updated', count(*) filter (where not inserted))
  into v_out from up;
  return v_out;
end $$;

-- Removes YC-only companies the dataset no longer lists. Skipped when the list looks incomplete.
create or replace function public.remove_stale_yc(p_slugs text[])
returns json language plpgsql set search_path = public as $$
declare
  v_listed integer := coalesce(array_length(p_slugs, 1), 0);
  v_stale integer;
  v_deleted integer := 0;
begin
  select count(*) into v_stale from companies where sources @> array['yc'] and slug <> all (p_slugs);
  if v_listed < 1000 or v_stale > greatest(50, v_listed / 100) then
    return json_build_object('deleted', 0, 'kept', v_stale, 'skipped', true);
  end if;
  delete from companies where sources = array['yc'] and slug <> all (p_slugs);
  get diagnostics v_deleted = row_count;
  return json_build_object('deleted', v_deleted, 'kept', v_stale - v_deleted, 'skipped', false);
end $$;

revoke execute on function public.import_yc_companies(jsonb) from public, anon, authenticated;
revoke execute on function public.remove_stale_yc(text[]) from public, anon, authenticated;
grant execute on function public.import_yc_companies(jsonb) to service_role;
grant execute on function public.remove_stale_yc(text[]) to service_role;