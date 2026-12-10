# Architecture: Builder Day Mural

## Overview

Builder Day Mural is a real-time collaborative art wall built with Next.js 16 (App Router, React 19, TypeScript strict), Tailwind CSS v4, and Supabase (Postgres, Realtime, Anonymous Auth, Storage).

## Routes

- `/`: Landing page linking to `/play` and `/screen`.
- `/screen`: Public projector view and shareable URL (`WallRoot`, `WallCanvas`, `QrDock`).
- `/play`: Mobile contribution flow (`DrawRoot`, `StrokeCanvas`, `SelfiePanel`, `useWallSubmit`).
- `/host`: Host moderation console (`HostRoot`).

## Data Layer

Supabase Postgres is the single authority:

- `contributions`: `id`, `auth_uid`, `name`, `linkedin_url`, `x_handle`, `kind` (`stroke` or `selfie`), `strokes` (JSONB), `storage_path`, `status` (`pending`, `visible`, `removed`), `created_at`. Check constraints enforce that `stroke` rows carry `strokes` and `selfie` rows carry `storage_path`.
- `wall_state`: single row (`id = 1`) holding `lockdown`, `frozen`, `replay_started_at`, `updated_at`.
- `storage.buckets`: public `wall` bucket storing selfie `.webp` or `.png` stickers.
- `supabase_realtime` publication: broadcasts changes on both `contributions` and `wall_state`.
- RLS policies cover both `anon` and `authenticated` roles so anonymous phone sessions can insert and read seamlessly.

## Sync Contract

`src/lib/host/wall_sync.ts` maintains an ascending `created_at` list of `status = 'visible'` rows:

1. Initial fetch via `list_contributions()`.
2. `postgres_changes` subscription on `contributions` (`INSERT`, `UPDATE`, `DELETE`) and `wall_state` (`UPDATE`).
3. On `CHANNEL_ERROR`, `TIMED_OUT`, or `CLOSED`, arms a 10 s (`POLL_FALLBACK_MS`) full-reconciliation poll. Clears the poll on `SUBSCRIBED`.

## Deterministic Slot Layout

`src/lib/wall/layout.ts` maps `(index, id_hash(id))` to `{ x, y, rot, scale, zone }` with zero positional columns in Postgres:

- Total capacity: `280` slots (`112` `logo`, `112` `wall`, `56` `sky`).
- Interleaved `REGION_CYCLE`: 4 `logo`, 4 `wall`, 2 `sky` per 10 contributions.
- `logo` points use a golden-angle spiral point-in-polygon tested against `BOLT_VERTICES` inside `LOGO_BOX`.
- `wall` and `sky` points use seeded scatter deduped on a `0.012` lattice inside `WALL_ANCHORS` and `SKY_ANCHORS`.
- Indexes `>= 280` walk a deterministic perimeter ring inset from the frame edge.

## Two-Layer Canvas Renderer

`src/ui/screen/WallCanvas.tsx` separates static baking from 60 fps overlays:

- **Baked layer** (`OffscreenCanvas` or fallback canvas): draws `/mural-base.jpg` and all settled tiles. Re-bakes only when `contributions`, canvas dimensions, or newly decoded selfie images change.
- **Live layer**: blits the baked layer and draws only active `1.2 s` draw-in animations and the `5 s` decaying spotlight halo, keeping per-frame work `O(1)` in tile count.
