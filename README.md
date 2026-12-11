# Builder Day Mural

Do you ever look back on your high school yearbook? Get nostalgic reading the old signatures and notes from people you haven't met in years? Let's bring that same magic to Builder Day in Toronto.

**The Builder Day Mural is a collaborative art wall where attendees scan a QR, and draw, sign, or take a selfie. Their art ends up on the wall where the crowd graffiti-paints on the Toronto skyline over the day.**

Make your mark on the city, connect through art.

![Builder Day Mural final wall, signatures filling the Supabase bolt over the graffiti backdrop](final-mural.jpeg)

Live: https://builder-day-mural.vercel.app

## Product Overview

### User flow

1. Open the wall (`/` or `/screen`) and scan the QR code on the projector. Lands on `/play`.
2. Draw with one chalk ink (three widths, undo, clear) or switch to selfie mode (camera capture, live preview, consent checkbox).
3. Optionally add a name, LinkedIn URL, and X handle. Submit.
4. The piece appears on the wall within two seconds: strokes recolored to their zone's spray palette, selfies tinted green at render time (queued for approval only when lockdown is on).
5. On the wall, hover shows the contributor's name. Click opens a profile card with their unfiltered selfie and LinkedIn/X links.
6. The host console (`/host`) shows every entry in one table with remove and lockdown controls. `REPLAY THE DAY` plays the whole session back in 18 seconds.

One submission per 5 seconds. Nothing is ever deleted from the wall except by host removal.

### Supabase Infrastructure

| Layer | What it does |
|---|---|
| Anonymous Auth | Zero-signup phone sessions; `auth_uid` ties pieces to a session |
| Postgres | `contributions` + `wall_state`, RLS, the single source of truth |
| Realtime (`postgres_changes`) | INSERT/UPDATE/DELETE fan-out to the wall, plus `wall_state` for the replay trigger |
| Storage (`wall` bucket) | Selfie images, public read, anonymous write |
| PostgREST poll (10s fallback) | Heals missed realtime events; full reconciliation, not a cursor diff |
| Vercel | Hosting, four routes, env vars for the two public Supabase keys |

Stack: Next.js 16, React 19, Tailwind 4, TypeScript strict, Vitest, `qrcode`, `motion` (chrome transitions only), self-hosted Plus Jakarta Sans + Inter.

### How the art is created

Every contribution lands in one of 280 predefined slots across three zones: the Supabase bolt (112 slots), the Toronto skyline (112), and the sky (56). Slots fill in an interleaved cycle so all three zones grow together all day. A slot is a pure function of its index and the contribution's id hash, so no position is ever stored in the database: any restart rebuilds the identical mural from rows alone.

The slot geometry (bolt outline, skyline scatter, sky scatter) lives in tunable constants in `src/lib/wall/constants.ts`. Reshaping the art is a code edit, not a data migration. If the bolt is not reading the way you want mid-build: edit `BOLT_VERTICES`, reload `/`, and every existing signature re-seats into the new shape instantly.

The tuning loop:

1. Edit the geometry constants.
2. Preview locally against `toronto-graffiti-final2.jpeg`, the strict final target the completed mural must converge to.
3. Run the gates. `layout.test.ts` membership tests catch slots escaping the shape automatically.
4. Commit the tuning change as its own commit, so a bad experiment is one `git revert` away.
5. Deploy; every open wall picks up the new shape on reload.

Color follows the same rule: the phone stores one chalk ink, and the wall resolves each piece's color from its zone at render time. Recoloring the mural is a code change, never a data change.

### Feature breakdown

- **Public wall** (`/` and `/screen`): two-layer canvas (baked + animated overlay) rendering 400+ tiles at 60fps, draw-in animation, connection chip, empty state, freeze reveal card, collapsible QR dock.
- **Three zones**: 280 deterministic slots (bolt 112, skyline 112, sky 56) filled in interleaved order so all zones grow together. Overflow walks border rings. Positions are pure functions of index and id hash.
- **Timelapse replay**: host button or `R` key rewinds to zero and repaints the day in ~18 seconds.
- **Phone** (`/play`): draw and selfie modes (WebP/JPEG compression with 300 KB budget for high-resolution mobile photos), profile fields with prefilled `linkedin.com/in/` and `@` prefixes, zone badge on the done view, share button, offline draft queue (a failed submit survives reloads and retries on reconnect).
- **Host console** (`/host`): all-entries table (name, type, LinkedIn, X, EST timestamp, remove), approve for lockdown-queued pieces, lockdown and freeze toggles.

## How it works

- **Slots**: `slot = f(index, FNV-1a(id))` in `src/lib/wall/layout.ts`. Nothing positional is stored, so any restart rebuilds the identical mural from rows alone. Zone anchors (bolt polygon, skyline rects, sky rects) are tunable constants.
- **Color**: the phone stores one chalk ink. The wall ignores it and resolves color from the slot's zone at render time (`zone_spray`), so recoloring the whole mural is a code change, not a data migration.
- **Selfies**: resized and encoded to WebP or JPEG under 300 KB at capture, original colors stored. The green duotone is built once per image at render time and cached, so the profile popup shows the unfiltered photo.
- **Sync**: one Postgres row per piece is the single write path. The wall subscribes with `postgres_changes` and reconciles with a 10s full poll when the channel drops.
- **Replay**: `wall_state.replay_started_at` is the entire mechanism. Any trigger (phone button, laptop key) makes every open wall replay the contributions list in `created_at` order.

## Quick Start

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run lint` | ESLint |
| `npm test` | Vitest (111 tests) |
| `npm run seed` | Insert 60 placeholder doodles (idempotent) |

Environment: `.env.local` needs `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Database setup is one file: run `supabase/bringup_all.sql` in the Supabase SQL editor (schema, RLS, grants, storage, realtime), then enable anonymous sign-ins. Full day-of procedure in `docs/runbook.md`.

## Tests

111 tests across 4 files:

| File | Pins |
|---|---|
| `strokes.test.ts` (34) | normalization, RDP simplification, validation matrix, byte budget |
| `layout.test.ts` (29) | zone cycle balance, bolt containment, border-ring overflow, determinism |
| `moderation.test.ts` (28) | name blocklist, LinkedIn/X validation |
| `wall_sync.test.ts` (20) | realtime handlers against a fake channel, failure/recovery, poll reconciliation |

## Project Architecture

| Path | Purpose |
|---|---|
| `src/app/` | Routes: `/` (live mural), `/screen` (live mural), `/play` (draw & selfie), `/host` (moderation) |
| `src/lib/wall/` | Pure modules: `layout` (slots), `strokes` (capture pipeline), `image` (selfie processing), `moderation` (input validation), `constants`, `types` |
| `src/lib/host/wall_sync.ts` | Realtime subscription + poll fallback + `wall_state` listener |
| `src/lib/net/` | Typed Supabase client, persistence helpers, storage URL helper |
| `src/ui/kit/` | `LiquidButton`, `LiquidCard`, `use_cursor_glow` |
| `src/ui/screen/` | `WallRoot` (page), `WallCanvas` (renderer), `QrDock` |
| `src/ui/play/` | `DrawRoot` (page), `StrokeCanvas`, `SelfiePanel`, `use_wall_submit` |
| `src/ui/host/` | `HostRoot` (moderation console) |
| `supabase/` | Migrations `0005`, `0006`, one-shot `bringup_all.sql` |
| `scripts/seed_wall.mts` | Cold-start seeder |
| `public/mural-base.jpg` | Base art, rendered under every piece |
| `docs/` | runbook, architecture, decisions, tests, reviews |
| `DESIGN.md` | Design tokens and interaction rules |
