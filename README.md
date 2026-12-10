# Venture Scout Atlas

Work directly on main. Do NOT create a draft, fork or branch.

Build "Backed": an API for VC-funded startups. Developers sign up, get an API key, and query startups backed by Y Combinator, a16z and other investors, with filters. Use Lovable Cloud (Supabase) for auth, database and edge functions. Keep it super simple, fast and fully working end to end today.

## Design (copy exactly)
Neutral console look with blue accents: white background, hairline borders, 13px body type, no gradients, no decorative shadows, small 6px radius. Fonts: Geist Variable for text and Geist Mono Variable for code (install @fontsource-variable/geist and @fontsource-variable/geist-mono). Define every color once as theme tokens and never write hex codes in components:
- background oklch(1 0 0); body/console background oklch(0.988 0 0); foreground oklch(0.11 0 0)
- primary oklch(0.596 0.2204 260.15) with white text; ring the same blue
- secondary/muted oklch(0.965 0 0); muted text oklch(0.49 0 0); accent oklch(0.955 0 0)
- borders/hairlines/inputs oklch(0.93 0 0); destructive oklch(0.55 0.22 25); success oklch(0.6 0.15 150)
- type scale: landing title 44px/52px weight 500, letter-spacing -0.02em (24px on mobile); title 24px/32px 600; subtitle 16px/22px 500; body 13px/20px; caption 12px/16px
- dialogs: hairline border, white, soft deep shadow, 45% black overlay with 4px blur
Mobile-friendly. No emojis.

## Pages
1. Landing (/): top nav with "Backed" wordmark, Docs, Log in, and a blue "Get API key" button. Hero title "Every VC-backed startup. One API." Subtitle "Filter startups by investor, batch, industry, location, stage and hiring status. One key, clean JSON." Two buttons: "Get API key" and "Read the docs". Below: a code panel showing a real curl request and a trimmed JSON response, a row of filter chips (investor, batch, industry, location, status, team size, hiring), and a 3-step "How it works" (Sign up, Copy your key, Call the API). Show the live total company count from the database. Simple footer. Never invent numbers or testimonials.
2. Sign up / Log in: email and password with Supabase auth. After sign up go straight to the dashboard.
3. Dashboard (/dashboard): 
   - API keys: "Create key" (optional name). Generate keys like `bk_` + 32 random characters. Show the full key ONCE in a dialog with a copy button, then only show name, last 4 characters, created date, last used. Store only a SHA-256 hash of the key, never the key itself. Revoke button with a confirm dialog.
   - Usage: requests today and this month for the user's keys.
   - Playground: pick filters from dropdowns (filled from /v1/filters), pick one of the user's keys (user pastes it, since we never store it), run the request, show the JSON and the matching curl command.
4. Docs (/docs): every endpoint, every filter, auth header, rate limits, errors and pagination, each with a curl example and an example response.

## Data
Table `companies`: id, slug (unique), name, website, one_liner, long_description, logo_url, investors (text[], e.g. {"Y Combinator"}), yc_batch (e.g. "W24"), industries (text[]), tags (text[]), status (Active, Acquired, Public, Inactive), stage, team_size (int), locations (text[]), country, regions (text[]), is_hiring (bool), launched_at (timestamptz), source, source_url, updated_at. Indexes for every filter (GIN on arrays, plus full-text search on name, one_liner and long_description).

Importer edge function `import-yc`: fetch https://yc-oss.github.io/api/companies/all.json (a free public dataset of YC's launched companies, updated daily), inspect the actual JSON fields and map them (expected fields include name, slug, website, one_liner, long_description, small_logo_thumb_url, team_size, industries, tags, batch, status, stage, all_locations, regions, isHiring, launched_at, url). Normalize the batch to short form like W24/S24/F24/X25 while also keeping the original. Set investors to {"Y Combinator"}. Upsert by slug in batches of 500. Run it once right away so the database is full, and schedule it daily with pg_cron.

Also add an admin-only CSV import (role stored in a separate `user_roles` table, checked server-side) so more investors' portfolios (a16z, Sequoia, etc.) can be uploaded: columns name, website, one_liner, investors, industries, country, stage, status. Merge with existing companies by website domain, adding the investor to the investors array instead of duplicating.

Tables `api_keys` (user_id, name, key_hash, last4, created_at, last_used_at, revoked_at) and `api_usage` (key_id, user_id, endpoint, status, created_at). RLS on everything: users only see their own keys and usage. `companies` is not readable directly by clients; it's served only through the API.

## API (edge function `v1`, public URL shown in Docs)
Auth: header `Authorization: Bearer bk_...`. Hash the key, look it up, reject revoked or unknown keys with 401 JSON. Rate limit 60 requests per minute and 1,000 per day per key (429 with retry_after). Log every request to api_usage and update last_used_at. CORS enabled. All responses JSON.
- GET /v1/companies with query filters: q (full-text), investor, batch, industry, tag, country, location, region, status, stage, hiring (true/false), team_size_min, team_size_max, launched_after, launched_before, sort (name, team_size, launched_at, default newest), limit (default 25, max 100), cursor. Multiple values comma-separated (e.g. industry=Fintech,B2B). Response: { data: [...], next_cursor, total }.
- GET /v1/companies/{slug}: one company or 404.
- GET /v1/filters: every available value with counts for investor, batch, industry, country, status, stage.
- GET /v1/stats: totals by investor, batch and industry.
Errors always look like { "error": { "code", "message" } }.

When done, make sure: sign up works, creating a key works, the importer has filled the database, and a curl call with a real key to /v1/companies?batch=W24&hiring=true returns results.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://venture-scout-atlas.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/25846475-de0d-4e0f-a725-55207e79252c).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
