# Web launch

The website is a static Vite build on Vercel, plus two serverless routes for weather. Accounts and calendars live in Supabase. Keep that stack. Do not add a separate API server.

## Public URLs

Until a custom domain is attached:

| Page | URL |
| --- | --- |
| Home | https://aridia.vercel.app/ |
| Privacy | https://aridia.vercel.app/privacy |
| Terms | https://aridia.vercel.app/terms |
| Support | https://aridia.vercel.app/support |
| Delete account | https://aridia.vercel.app/delete-account |

If you add a custom domain, update `siteUrl` in `app.config.json`, set `VITE_SITE_URL`, and replace these URLs in the store listings.

## Required Vercel environment

Set these on the Vercel project, then redeploy. `VITE_*` values are baked in at build time.

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`
- `VITE_SUPPORT_EMAIL`
- `VITE_DEVELOPER_NAME`
- `OPENWEATHER_API_KEY` (server only, never `VITE_`)

The production web build fails if the four `VITE_*` values above are missing.

## Custom domain and HTTPS

1. Buy a domain you control.
2. In Vercel: Project → Settings → Domains → add the domain.
3. Create the DNS records Vercel shows.
4. Wait for HTTPS. Vercel issues the certificate.
5. Update Supabase Auth Site URL and redirect URLs, Google OAuth origins, and store listing URLs.

`aridia.vercel.app` can stay as a fallback hostname.

## Rollback

If a deploy breaks the site:

1. Open the Vercel project → Deployments.
2. Find the last good production deployment.
3. Use Instant Rollback, or promote that deployment.

Git revert plus a new deploy also works. Do not roll back the database unless a migration actually changed data. This app currently applies schema by running `supabase/schema.sql`.

## Backups

Supabase Free does not keep automatic backups and can pause after inactivity. Use Supabase Pro before real user calendars are stored. Pro keeps daily backups for 7 days.

To make a manual backup:

```
supabase db dump --db-url "$DATABASE_URL" -f aridia-backup.sql
```

Keep dumps off the public repo. Guest calendars live only on the user's device and are not in these backups.

## After each production deploy

- `/login` can sign in
- `/api/weather?lat=37.77&lon=-122.42` returns a forecast, not `Weather is not configured`
- `/privacy`, `/terms`, and `/support` show your real name and email
- `/delete-account` can delete a test account
- `/robots.txt` and `/sitemap.xml` return text/XML, not the app shell
