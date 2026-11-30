# ADR 0010: Production migrations run in Vercel's production build

- Status: accepted
- Date: 2026-11-30

## Context

CLAUDE.md asks for Drizzle migrations to run before deploy. Vercel deploys straight from GitHub, separately
from GitHub Actions, so a CI job that migrated the production database would race the deploy: new code
could go live before its tables exist.

## Decision

Vercel's build command is `pnpm vercel-build` (`vercel.json`), which runs `scripts/vercel-build.mjs`:

- **Production builds** (`VERCEL_ENV=production`) apply every pending Drizzle migration to the production
  database (`DATABASE_URL_UNPOOLED`, Neon `main`), then run `next build`. A failed migration fails the build,
  so the previous deployment stays live. A production build without the database URL refuses to build.
- **Preview and local builds** never migrate. Previews currently share the production database settings,
  and unreleased migrations must not reach production data.

## Consequences

- Migrations must stay backward compatible with the version still serving while the build runs
  (add before you remove), since the old deployment keeps running until the new one is promoted.
- Previews run new code against the production schema; a preview that needs a new table fails until
  release. Giving previews their own Neon branch (Neon's Vercel integration) would fix that.
- CI still checks that `drizzle/` matches `schema.ts` and applies every migration to the `test` branch.
