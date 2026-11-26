# MY CRM

MY CRM is being developed incrementally as a multi-workspace CRM. The current commit establishes the Next.js application shell only; CRM data and Supabase-backed features are not implemented yet.

## Requirements

- Node.js 20 or later
- npm
- A Supabase project is not required for the shell. Supabase connection settings are documented in `.env.example` for the upcoming integration phase.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Validate a production build with:

```bash
npm run build
```

## Current scope

- Next.js App Router, React, TypeScript, Tailwind CSS, and Lucide icons.
- Responsive shell with a collapsible/mobile sidebar and navigation search.
- Light, dark, and system theme selection stored in this browser.
- English and Bahasa Indonesia labels for the shell, stored in this browser.
- No sample business data, database connection, authentication, or CRM CRUD workflows are present at this stage.

Navigation entries for modules not yet implemented are intentionally disabled; they do not imply that those features are available.

## Supabase setup (planned)

Create `.env.local` from `.env.example` and supply the Supabase project URL and publishable/anon key when the data integration phase begins. Never put a service-role key in browser code or commit credentials. No migrations have been applied by this repository setup.
