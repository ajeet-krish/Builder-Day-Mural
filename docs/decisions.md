# Technical Decisions

## D1: Deterministic Slot Layout Without Positional Columns

Slots derive purely from `(index, id_hash(id))` in `src/lib/wall/layout.ts` across 280 capacity (`112` logo, `112` wall, `56` sky) interleaved in a 4/4/2 `REGION_CYCLE`, plus a deterministic border ring for overflow (`>= 280`). Storing zero coordinates in Postgres ensures any client or replay reconstructs the exact same mural from rows alone.

## D2: Render-Time Zone Recolor and Selfie Duotone

Phones submit strokes in a single chalk ink (`#F5F5F5`) and selfies in original color. `WallCanvas.tsx` recolors strokes per zone (`80%` green / `20%` white on the logo bolt; `70%` / `30%` on wall and sky) and caches a 4-tone green duotone canvas per selfie, keeping original photos intact for the profile popup.

## D3: Realtime Plus Full-Reconciliation Poll Fallback

`src/lib/host/wall_sync.ts` pairs `postgres_changes` (`INSERT`, `UPDATE`, `DELETE` on `contributions`; `UPDATE` on `wall_state`) with a 10 s full-reconciliation poll (`list_contributions()`) whenever the channel errors. A full reconciliation ensures moderation status flips (`visible` to `removed`) on older rows are never missed.

## D4: Stateless Timelapse Replay via `wall_state.replay_started_at`

Triggering `REPLAY THE DAY` updates `wall_state.replay_started_at`. `WallRoot` compares against a mount baseline so loading `/screen` never replays an old trigger, then steps through the sorted contribution list over ~18 s before snapping back to live.

## D5: Single Table for Both Payload Kinds

Both `stroke` and `selfie` contributions live in `public.contributions`, guarded by `contributions_payload_check` (`kind = 'stroke'` requires `strokes` and null `storage_path`; `kind = 'selfie'` requires `storage_path` and null `strokes`).

## D6: Liquid Glass Dark-Only Design Lock

`DESIGN.md` locks a dark-only palette (`#0B0F1A` canvas, `#3ECF8E` Supabase green accent) with Apple liquid glass surfaces (`.liquid-glass`, `.liquid-glow`, `.liquid-press`), `Plus Jakarta Sans Variable` for display headlines, and system monospace for data.

## D7: Graffiti Backdrop With Signatures Forming the Bolt

`public/mural-base.jpg` now copies `toronto-graffiti-nologo.jpeg` (2720x1530): the full graffiti scene with the Supabase bolt area left as empty brick. The `logo` zone slots from D1 already fall inside `BOLT_VERTICES` at `LOGO_BOX` (x `0.39` to `0.61`, y `0.15` to `0.57`), which matches that empty center, so the crowd's 80% green signature strokes paint the bolt into the gap while the backdrop covers every other empty space. `toronto-graffiti-final2.jpeg` remains the convergence target, since it equals the new backdrop plus the completed bolt.
