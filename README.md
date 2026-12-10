# Builder Day Mural

A collaborative Toronto art wall built for Supabase Builder Day. Attendees scan a QR code on the projector, draw with chalk ink or capture a selfie from their phone, and watch their piece land live on the public wall as the crowd collectively fills the Supabase bolt and surrounding Toronto scene.

## Routes

- `/`: Landing page with links to `/play` and `/screen`.
- `/screen`: Public projector wall and shareable URL. Renders the two-layer canvas, live `JUST ADDED` ticker, connection status, collapsible QR dock, hover attribution card, contributor profile dialog, freeze state, and timelapse replay (`R` key).
- `/play`: Mobile contribution flow with `Draw` and `Selfie` modes, stroke width tiers (`4`, `9`, `16` px), undo/clear, optional profile links (name, LinkedIn, X handle), required photo consent, offline draft queue, and zone confirmation badge.
- `/host`: Moderation console for the event host. Lists all `pending` and `visible` entries newest first, supports `Approve` and `Remove` actions, `lockdown` and `Freeze wall` toggles, and `REPLAY THE DAY`.

## Quick Start

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure `.env.local` with your Supabase project URL and publishable key:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```
3. Apply `supabase/bringup_all.sql` in your Supabase project and enable **Authentication -> Providers -> Anonymous**.
4. Seed 60 deterministic starter doodles (optional, idempotent):
   ```bash
   npm run seed
   ```
5. Run locally:
   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev`: Start the Next.js development server.
- `npm run build`: Build the production bundle with Turbopack.
- `npm run lint`: Run ESLint (`core-web-vitals` + TypeScript).
- `npm run start`: Serve the production build locally.
- `npm test`: Run the Vitest suite (4 files, 112 tests).
- `npm run seed`: Insert 60 deterministic placeholder doodles when fewer than 20 rows exist.

## Architecture

- **Database**: Supabase Postgres (`contributions` and `wall_state` tables) with Row Level Security enabled for `anon` and `authenticated` roles, plus a public `wall` storage bucket for selfies.
- **Sync**: `src/lib/host/wall_sync.ts` subscribes to `postgres_changes` on `contributions` and `wall_state` with a 10 s full-reconciliation poll fallback.
- **Deterministic Layout**: `src/lib/wall/layout.ts` assigns every contribution a slot `(x, y, rot, scale, zone)` purely from `(index, id_hash(id))` across 280 slots (`112` logo, `112` wall, `56` sky) plus a deterministic border ring for overflow.
- **Renderer**: `src/ui/screen/WallCanvas.tsx` uses a baked offscreen canvas plus an animated overlay layer for O(1) per-frame updates.
