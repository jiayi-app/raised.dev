create or replace function public.company_json(c public.companies)
returns json language sql stable set search_path = public as $$
  select row_to_json(t) from (
    select c.id, c.slug, c.name, c.website, c.one_liner, c.long_description, c.logo_url,
      c.investors, c.investor_sources, c.yc_batch, c.yc_batch_original, c.yc_url, c.top_company,
      c.a16z_speedrun_cohort, c.industries, c.tags, c.status, c.stage, c.team_size, c.year_founded,
      c.locations, c.country, c.regions, c.hq_state, c.is_hiring, c.open_jobs, c.launched_at,
      case when c.founders is null then null else (
        select coalesce(json_agg(json_build_object('name', f.value->>'name', 'title', f.value->>'title',
          'bio', f.value->>'bio', 'linkedin_url', f.value->>'linkedin_url', 'twitter_url', f.value->>'twitter_url')
          order by f.ord), '[]'::json)
        from jsonb_array_elements(c.founders) with ordinality as f(value, ord)) end as founders,
      c.primary_partner, c.linkedin_url, c.twitter_url, c.github_url, c.crunchbase_url, c.facebook_url,
      c.women_founded, c.black_founded, c.hispanic_latino_founded, c.nonprofit,
      c.last_raise_date, c.last_raise_amount, c.raises, c.industry_group, c.sec_cik,
      c.sources, c.source, c.source_url, c.enriched_at, c.updated_at
  ) t
$$;