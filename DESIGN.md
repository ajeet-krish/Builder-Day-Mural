# Design Lock: Builder Day Mural

Dark-only Apple liquid glass interface over a dark Toronto graffiti backdrop, anchored by Supabase green (`#3ECF8E`).

## Color Palette

| Token | Hex | Usage |
| --- | --- | --- |
| `--color-canvas` | `#0b0f1a` | Page background canvas |
| `--color-text-primary` | `#f2f5ff` | Primary foreground text |
| `--color-accent` | `#3ecf8e` | Primary CTA, live dot, spotlight halo, logo zone spray |
| `--color-accent-hover` | `#45d89b` | Primary button hover |
| `--color-accent-press` | `#35b87c` | Primary button active |
| `--color-ink-dark` | `#0d0d0d` | Dark text on green fills, wall canvas backdrop |
| `--color-danger` | `#ff6b6b` | Error banners and remove actions |
| Chalk Ink | `#f5f5f5` | Single phone stroke color (`DEFAULT_INK`) |
| Deep Green | `#006233` | Selfie duotone shadow midtone |

## Typography

- **Display**: `Plus Jakarta Sans Variable` (`--font-display-family`), `-0.02em` tracking, optical sizing enabled.
- **Data / UI**: System monospace stack (`ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`) via `--font-data`.

## Liquid Glass Recipe

- `.liquid-glass`: translucent dark gradient (`rgba(255, 255, 255, 0.09)` to `rgba(11, 13, 22, 0.72)`), `backdrop-filter: blur(26px) saturate(190%)`, `1px solid rgba(255, 255, 255, 0.15)`, inset top highlight and soft drop shadow.
- Mobile tier (`max-width: 639.98px`): reduced blur (`16px`) for mobile GPU headroom.
- `.liquid-glow`: radial green cursor glow tracking `--mx` and `--my` on fine pointers (`hover: hover` and `pointer: fine`), disabled under `prefers-reduced-motion: reduce`.
- `.liquid-press`: deepens inset top highlight on `:active`.

## Motion Language

- Chrome transitions use `motion/react` with spring physics (`stiffness: 260..700`, `damping: 22..40`).
- Canvas draw-in animation runs `1200 ms` (`ease_out_cubic`), spotlight halo decays over `5000 ms`.
- Reduced motion (`prefers-reduced-motion: reduce`) disables springs, cursor glow, and canvas draw-in animations.

## Art & Zone Rules

- `public/mural-base.jpg` is the static 16:9 backdrop painted onto the baked canvas layer.
- `toronto-graffiti-final2.jpeg` is the strict visual target reference for geometry and color convergence.
- Strokes are recolored at render time by `zone_spray`: `logo` is 80% `#3ECF8E` and 20% `#F5F5F5`; `wall` and `sky` are 70% `#3ECF8E` and 30% `#F5F5F5`.
- Selfies are stored in original color (`512 px` max, rounded corners, `81920` byte cap) and rendered on the wall with a cached 4-tone green duotone ramp (`#0D0D0D`, `#006233`, `#3ECF8E`, `#F5F5F5`).

## Exclusions

- No light theme.
- No emoji in UI chrome.
- No third-party animation libraries beyond `motion`.
