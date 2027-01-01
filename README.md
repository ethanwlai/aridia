# Aridia

Aridia is a calendar and task planner that reorders the day around how motivated you feel. The website is a React + Vite app. The iOS and Android apps are Capacitor shells around the same web UI.

Production site: [https://aridia.vercel.app](https://aridia.vercel.app)

## Local development

```
npm ci
copy .env.example .env.local
npm run dev
```

Fill `.env.local` with your Supabase URL and anon key. Never put the service role key in the frontend. See [docs/setup-guide.md](docs/setup-guide.md) for every dashboard step.

Useful commands:

- `npm run dev` — local app with the weather proxy
- `npm test` — unit tests
- `npm run lint` — ESLint
- `npm run build` — production web build
- `npm run preview` — preview the production build

A production web build requires `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPPORT_EMAIL`, and `VITE_DEVELOPER_NAME`.

## Docs

- [Setup guide](docs/setup-guide.md) — Apple, Google, Supabase, Vercel, and store submission
- [Web launch](docs/web-launch.md) — hosting, rollback, backups, and the public URLs
- [Docs index](docs/README.md)

## Stack

- Frontend: React, Vite, React Router
- Auth and database: Supabase
- Hosting and weather API: Vercel
- Native apps: Capacitor for iOS and Android
