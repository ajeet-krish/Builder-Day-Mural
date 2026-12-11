<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Builder Day Mural

A collaborative Toronto art wall for Supabase Builder Day. Attendees scan a QR code on the projector, draw a piece or submit a selfie on their phone, and watch it land live on the public wall.

## Quick Commands

- `npm run build`: production build (Turbopack)
- `npm run dev`: dev server with hot reload
- `npm run lint`: ESLint with `core-web-vitals` and TypeScript rules
- `npm run start`: serve the production build
- `npm test`: Vitest run (4 files, 113 tests)
- `npm run seed`: cold-start seeder (60 placeholder doodles, idempotent)

## Conventions

- STRICT NO-COMMENTS RULE: write zero code comments in `.ts`, `.tsx`, and `.mts` files. No header comments, no inline explanations, no doc comments, no TODOs. Code must be self-explanatory through naming. When editing an existing file, delete any comment you touch. (Prose files like `README.md` and `docs/*.md` keep normal writing.)
- No em dashes or double hyphens in prose. Use periods and full sentences.
- Preserve the two Next.js blocks at the top of this file verbatim. `next dev` re-creates them.
- TypeScript strict mode. No `any` without a clear justification.
- Tailwind 4 loads through `@tailwindcss/turbopack` in `next.config.ts`. No `tailwind.config` file.
- `snake_case` for lib functions and state fields. `PascalCase` for TypeScript types and components.
- The Supabase service role key must never reach the client bundle. Anon/publishable key only in `.env.local`.
- Migration `0005_wall_contributions.sql` and `0006_wall_replay.sql` column lists are the single source of truth for `src/lib/net/supabase.ts` types.
- Path alias `@/*` maps to `./src/*`. Prefer it over relative imports.
- Design lock lives in `DESIGN.md` (liquid glass, dark only, Supabase green accent).

## Project Map

- `src/app/layout.tsx`: root layout, self-hosted Plus Jakarta Sans display font, mural metadata
- `src/app/template.tsx`: App Router transition wrapper
- `src/app/page.tsx`: landing page with links to `/screen` and `/play`
- `src/app/screen/`: public wall page (`/screen`), `WallRoot` + `WallCanvas` + `QrDock`
- `src/app/play/`: phone drawing and selfie screen (`/play`), `DrawRoot` + `StrokeCanvas` + `SelfiePanel`
- `src/app/host/`: phone moderation console (`/host`), `HostRoot`
- `src/lib/wall/`: pure wall modules (`types`, `constants`, `strokes`, `layout`, `moderation`, `image`)
- `src/lib/host/wall_sync.ts`: `postgres_changes` subscription plus 10 s poll fallback
- `src/lib/net/`: Supabase client and `wall_persistence` data access
- `scripts/seed_wall.mts`: cold-start seeder
- `supabase/bringup_all.sql`: one-shot project bring-up script
- `supabase/migrations/0005_wall_contributions.sql`: `contributions`, `wall_state`, storage, RLS, realtime
- `supabase/migrations/0006_wall_replay.sql`: `replay_started_at` column and `wall_state` realtime
- `public/mural-base.jpg`: rendered base art (static 16:9 frame), copied from the nologo source
- `toronto-graffiti-nologo.jpeg`: source art for the base backdrop, graffiti everywhere with the bolt area left as empty brick for signatures
- `toronto-graffiti-final2.jpeg`: strict final target reference image (verification only, never rendered)
- `docs/`: runbook, architecture, decisions, reviews, tests

## Status

| Milestone | Description | Status |
| --- | --- | --- |
| Core Setup | Clean initialization, schema, layout engine, sync, UI, and 112 tests | Complete |
| Infra & Deploy | Supabase project provisioning, bring-up SQL, and Vercel production deploy | Complete |
| Design System | Unified Apple liquid glass tokens, button family, motion, and typography | Complete |
| Polish & Smoke | Approved UX/perf improvements and end-to-end demo verification | Complete |
| Backdrop Swap | Graffiti backdrop replaces sparse base art, signatures fill the empty bolt area | Complete |

## Deep Docs

- [Runbook](docs/runbook.md): day-of checklist, fresh-project bring-up, demo script, failure ladder
- [Architecture](docs/architecture.md): system design, sync contract, deterministic layout, rendering
- [Decisions](docs/decisions.md): standalone technical decision records
- [Reviews](docs/reviews.md): current code and security review status
- [Tests](docs/tests.md): test inventory and verification gates
