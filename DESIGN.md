# Design Lock: Builder Day Mural

Dark-only Apple liquid glass interface over a dark Toronto graffiti backdrop, anchored by Supabase emerald (`#3ECF8E`) with mint and ice caustic rims.

## Color Palette

| Token | Hex / Value | Usage |
| --- | --- | --- |
| `--color-canvas` | `#0b0d14` | Primary dark surface canvas |
| `--color-surface-elevated` | `#121521` | Elevated table header and dark container fallback |
| `--color-text-primary` | `#f2f5ff` | Primary foreground text |
| `--color-text-muted` | `rgba(242, 245, 255, 0.68)` | Secondary labels and helper text |
| `--color-accent` | `#3ecf8e` | Primary CTA, live dot, spotlight halo, logo zone spray |
| `--color-accent-hover` | `#45d89b` | Primary button hover |
| `--color-accent-press` | `#35b87c` | Primary button active |
| `--color-ink-dark` | `#0d0d0d` | Dark text on green fills, wall canvas backdrop |
| `--color-danger` | `#ff6b6b` | Error banners and remove actions |
| `--color-warning` | `#ffd166` | Lockdown and freeze controls |
| Chalk Ink | `#f5f5f5` | Single phone stroke color (`DEFAULT_INK`) |
| Deep Green | `#006233` | Selfie duotone shadow midtone |
| Caustic Ice | `rgba(139, 233, 253, 0.14)` | Subtle bottom glass rim and active press caustic |

## Typography

- **Display & Buttons**: `Plus Jakarta Sans Variable` (`--font-display-family`), `-0.02em` tracking, optical sizing enabled.
- **UI Body**: `Inter Variable` (`--font-body-family`), antialiased, `optimizeLegibility`.
- **Data / Monospace**: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` (`--font-mono-family`) with `font-variant-numeric: tabular-nums` strictly for piece counters, EST timestamps, and status pills.

## Geometry & Liquid Glass Recipe

- **Radii**: `9999px` (`rounded-full`) for all `LiquidButton` pills and segmented bars; concentric `24px` (`rounded-3xl`) for outer glass cards; `16px` (`rounded-2xl`) for nested controls and inputs.
- **`.liquid-glass`**: translucent dark gradient (`rgba(255, 255, 255, 0.09)` to `rgba(11, 13, 22, 0.72)`), `backdrop-filter: blur(26px) saturate(190%)`, `1px solid rgba(255, 255, 255, 0.15)`, top specular highlight `inset 0 1px rgba(255, 255, 255, 0.26)`, emerald/ice bottom rim `inset 0 -1px rgba(139, 233, 253, 0.14)`, and `0 20px 44px -16px rgba(0, 0, 0, 0.68)`.
- **Mobile tier (`max-width: 639.98px`)**: reduced `backdrop-filter: blur(16px) saturate(180%)` for mobile GPU headroom.
- **`.liquid-glow`**: radial Supabase emerald (`#3ECF8E`), mint (`#6EE7B7`), and ice (`#8BE9FD`) cursor glow tracking `--mx` and `--my` on fine pointers (`(hover: hover) and (pointer: fine)`), disabled under `prefers-reduced-motion: reduce`.
- **`.liquid-press:active`**: caustic emerald and ice side bloom (`-2px 0 14px rgba(62, 207, 142, 0.42), 2px 0 14px rgba(139, 233, 253, 0.36)`) plus brightened top specular rim.

## Button Family & Motion Language

- **Single Button Family (`LiquidButton`)**: `primary`, `secondary`, `danger`, `warning` variants across `sm` (`h-9 px-4`), `md` (`h-12 px-6`), `lg` (`h-[52px] px-7`), and `orb` (`h-11 w-11 p-0`) sizes.
- **Spring Physics**: `{ type: "spring", stiffness: 440, damping: 24 }`, `whileHover: { scale: 1.035 }` on fine pointers, `whileTap: { scale: 0.94 }`.
- **Segmented Toggle**: `.liquid-nav-indicator` sliding pill via `motion` `layoutId` for `Draw` and `Selfie` modes.
- **View Transitions**: `AnimatePresence mode="wait"` spring transitions between `draw`, `form`, and `done` views on `/play`, and animated `JUST ADDED` ticker entries on `/screen`.
- **Wall Canvas**: `1200 ms` draw-in (`ease_out_cubic`), `5000 ms` decaying spotlight halo.
- **Reduced Motion**: `prefers-reduced-motion: reduce` disables scale springs, cursor glow, and canvas draw-in animations.

## Iconography & Focus States

- **Icons**: Lucide icons at `strokeWidth={1.5}` across all routes.
- **Focus Rings**: `2px` `#3ECF8E` outline with `2px` offset (`#FF6B6B` on danger, `#FFD166` on warning).

## Art & Zone Rules

- `public/mural-base.jpg` is the static 16:9 backdrop painted onto the baked canvas layer.
- `toronto-graffiti-final2.jpeg` is the strict visual target reference for geometry and color convergence.
- Strokes are recolored at render time by `zone_spray`: `logo` is 80% `#3ECF8E` and 20% `#F5F5F5`; `wall` and `sky` are 70% `#3ECF8E` and 30% `#F5F5F5`.
- Selfies are stored in original color (`512 px` max, rounded corners, `81920` byte cap) and rendered on the wall with a cached 4-tone green duotone ramp (`#0D0D0D`, `#006233`, `#3ECF8E`, `#F5F5F5`).

## Exclusions

- No light theme.
- No emoji in UI chrome.
- No third-party animation libraries beyond `motion`.
