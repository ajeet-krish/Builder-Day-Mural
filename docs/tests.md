# Test Inventory

Vitest 5 (`vitest.config.ts`) runs in the `node` environment with `@/*` mapped to `./src/*` and `globals: false`.

## Suite Summary

Total: **4 files, 112 tests, 0 failures**.

| Test File | Count | Coverage |
| --- | --- | --- |
| `src/lib/wall/__tests__/strokes.test.ts` | 34 | Normalize/denormalize round trips, RDP simplification, validation rejection matrix, width tiers, 8192-byte payload budget |
| `src/lib/wall/__tests__/layout.test.ts` | 29 | `TOTAL_SLOTS` at 280, 4/4/2 cycle balance, 112/112/56 zone capacities, bolt containment, border ring overflow, determinism |
| `src/lib/wall/__tests__/moderation.test.ts` | 29 | Name length and blocklist, LinkedIn scheme normalization and domain/path checks, X handle validation |
| `src/lib/host/__tests__/wall_sync.test.ts` | 20 | Mocked Realtime channel: initial fetch ordering, INSERT/UPDATE/DELETE handlers, channel failure poll arming, recovery reconciliation, `wall_state` listener |

## Verification Gates

Run all three after any change:

1. `npm run build` (Turbopack production build, exit 0)
2. `npm run lint` (ESLint, 0 errors; 2 accepted `next/img` warnings in `SelfiePanel.tsx` and `WallRoot.tsx`)
3. `npx vitest run` (4 files, 112 tests, 0 failures)
