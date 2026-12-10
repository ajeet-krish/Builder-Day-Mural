# Reviews

## Current Status

- **Architecture & Sync**: Verified via unit tests (`wall_sync.test.ts`, `layout.test.ts`, `strokes.test.ts`, `moderation.test.ts`) and TypeScript strict compilation.
- **Security & RLS**: Service role key is never referenced in client code. All Supabase tables use RLS policies covering `anon` and `authenticated` roles with explicit table grants. Edge validation in `src/lib/wall/moderation.ts` is backed by Postgres check constraints in `0005_wall_contributions.sql`.
- **Lint & Build**: `npm run lint` passes with 0 errors (2 accepted `next/img` warnings for dynamic blob/storage URLs in `SelfiePanel.tsx` and `WallRoot.tsx`). `npm run build` passes with Turbopack.

## Known Follow-Ups

- Hover card pointer coordination between the card and canvas (`WallRoot.tsx` / `WallCanvas.tsx`).
- Consolidate the selfie storage URL builder across `WallCanvas.tsx` and `WallRoot.tsx` into one shared helper.
- Unify button and typography tokens across `/screen`, `/play`, and `/host` during the design system pass.
