# Runbook: Builder Day Mural

## Fresh Project Bring-Up

1. Create a Supabase project and copy its URL and publishable key into `.env.local` (`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).
2. Run `supabase/bringup_all.sql` once in the SQL editor. It applies migrations `0005_wall_contributions.sql` and `0006_wall_replay.sql`, table grants, RLS policies for `anon` and `authenticated`, the public `wall` storage bucket, realtime publication entries, and PostgREST schema cache reloads.
3. Enable **Authentication -> Providers -> Anonymous** in the Supabase dashboard.
4. Verify with both smoke queries:
   ```sql
   select id, kind, status from contributions limit 1;
   select id, lockdown, frozen, replay_started_at from wall_state where id = 1;
   ```
5. Seed 60 deterministic starter doodles (idempotent; skips at 20+ rows):
   ```bash
   npm run seed
   ```
6. Deploy to Vercel with framework `nextjs`, both `NEXT_PUBLIC_` environment variables set on `production`, and Deployment Protection disabled so attendees can reach `/play` and `/screen` without login.

## Day-Of Checklist

- Open `/screen` in full-screen on the projector laptop and verify the status pill shows `live`.
- Confirm the QR dock in the bottom right is open and scannable from a phone.
- Open `/host` on the operator's phone and verify `ALL ENTRIES` loads.

## Demo Script

1. Scan the QR code on `/screen` with a phone to open `/play`.
2. Draw a mark in `Draw` mode, tap `Put it on the wall`, optionally enter a name/LinkedIn/X handle, and tap `Add to the wall`.
3. Confirm the new piece appears on `/screen` within 2 seconds with its green spotlight halo and zone badge on `/play`.
4. Switch to `Selfie` mode on `/play`, capture a photo, check consent, and submit.
5. Approve the selfie in `/host` (or toggle `lockdown` to queue all submissions) and confirm it appears on `/screen` with green duotone styling.
6. Press `R` on `/screen` (or tap `REPLAY THE DAY` on `/host`) to watch the timelapse replay snap back to live.

## Failure Ladder

- **Phone cannot submit**: Check `/host` to verify `frozen` is off and Anonymous Auth is enabled in Supabase. Failed submissions stay queued locally (`wall_draft` in `localStorage` for strokes, in-memory blob for selfies) and retry automatically on reconnect.
- **Wall stops updating live**: `wall_sync.ts` automatically falls back to a 10 s PostgREST poll whenever the Realtime channel drops.
- **Unwanted content on the wall**: Tap `Remove` on the row in `/host`, or toggle `lockdown` to require host approval for new pieces.
