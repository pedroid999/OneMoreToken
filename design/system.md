# Design system — One More Token

Synced from project sources (read-only). Token files are data (spec §8.2): `data/theme/base.json` and `data/theme/themes.json`. `apps/web/src/theme/css.ts` projects them into CSS custom properties; `apps/web/src/theme/vega.ts` into the Vega-Lite theme. Three Kanagawa themes: **wave** (dark, default), **dragon** (deeper dark), **lotus** (light, default light). Themes are selected with `:root[data-theme="<name>"]`, densities with `:root[data-density]`.

Source paths: `data/theme/base.json`, `data/theme/themes.json`, `apps/web/src/theme/css.ts`, `apps/web/src/theme/vega.ts`, `apps/web/src/theme/tokens.ts`, `data/theme/README.md`.

## Semantic colors

Source: `data/theme/themes.json` (wave may carry adjustments applied — adjustments shown are the reference tones before adjustment).

### wave (dark, default)

| `--color-bg` | `#1F1F28` |
| --- | --- |
| `--color-surface` | `#2A2A37` |
| `--color-surface-raised` | `#363646` |
| `--color-selection` | `#223249` |
| `--color-border` | `#54546D` |
| `--color-border-strong` | `#938AA9` |
| `--color-fg` | `#DCD7BA` |
| `--color-fg-muted` | `#A69FB8` |
| `--color-accent` | `#86A2DA` |
| `--color-success` | `#98BB6C` |
| `--color-warning` | `#FF9E3B` |
| `--color-danger` | `#FF777B` |
| `--color-info` | `#7FB4CA` |

### dragon (dark)

| `--color-bg` | `#181616` |
| --- | --- |
| `--color-surface` | `#282727` |
| `--color-surface-raised` | `#393836` |
| `--color-selection` | `#223249` |
| `--color-border` | `#625E5A` |
| `--color-border-strong` | `#7A8382` |
| `--color-fg` | `#C5C9C5` |
| `--color-fg-muted` | `#A6A49C` |
| `--color-accent` | `#8EA6B2` |
| `--color-success` | `#8AAB8A` |
| `--color-warning` | `#C4B28A` |
| `--color-danger` | `#D1938F` |
| `--color-info` | `#92A7A5` |

### lotus (light)

| `--color-bg` | `#F2ECBC` |
| --- | --- |
| `--color-surface` | `#E5DDB0` |
| `--color-surface-raised` | `#E7DBA0` |
| `--color-selection` | `#C9CBD1` |
| `--color-border` | `#A09CAC` |
| `--color-border-strong` | `#716E61` |
| `--color-fg` | `#535363` |
| `--color-fg-muted` | `#57554B` |
| `--color-accent` | `#455F8C` |
| `--color-success` | `#516439` |
| `--color-warning` | `#635E34` |
| `--color-danger` | `#AB3142` |
| `--color-info` | `#386474` |

## Chart series (`--chart-1` … `--chart-10`, ordered)

Source: `data/theme/themes.json`. Projected as `--chart-N` by `apps/web/src/theme/css.ts`; also the Vega-Lite `range.category`.

| # | wave | dragon | lotus |
| --- | --- | --- | --- |
| 1 | `#7E9CD8` | `#8BA4B0` | `#4D699B` |
| 2 | `#98BB6C` | `#87A987` | `#688149` |
| 3 | `#E6C384` | `#C4B28A` | `#77713F` |
| 4 | `#D27E99` | `#A292A3` | `#B35B79` |
| 5 | `#FFA066` | `#B6927B` | `#B86200` |
| 6 | `#957FB8` | `#8992A7` | `#624C83` |
| 7 | `#7AA89F` | `#8EA4A2` | `#597B75` |
| 8 | `#E46876` | `#C4746E` | `#C84053` |
| 9 | `#7FB4CA` | `#949FB5` | `#478094` |
| 10 | `#C0A36E` | `#B98D7B` | `#836F4A` |

## Typography

Source: `data/theme/base.json`. Mono-first identity: charts, numbers and data use the mono stack (Vega-Lite `font: base.font.mono`); sans is secondary.

- Fonts: `--font-mono` = `"FiraCode Nerd Font", "Fira Code", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`; `--font-sans` = `Inter, system-ui, -apple-system, "Segoe UI", sans-serif`.
- Type scale (`--font-size-*`): `xs` 0.75rem, `sm` 0.8125rem, `md` 0.875rem, `lg` 1rem, `xl` 1.25rem, `xxl` 1.75rem.
- Weights: regular 400, medium 500, bold 700.
- Line height: tight 1.2, normal 1.5.

## Spacing

Source: `data/theme/base.json`. Unit `--space-unit` = 4px (comfortable) or 3px (`:root[data-density="compact"]`); every step is `calc(var(--space-unit) × n)`.

| Token | n | comfortable | compact |
| --- | --- | --- | --- |
| `--space-0` | 0 | 0 | 0 |
| `--space-1` | 1 | 4px | 3px |
| `--space-2` | 2 | 8px | 6px |
| `--space-3` | 3 | 12px | 9px |
| `--space-4` | 4 | 16px | 12px |
| `--space-5` | 6 | 24px | 18px |
| `--space-6` | 8 | 32px | 24px |
| `--space-7` | 12 | 48px | 36px |
| `--space-8` | 16 | 64px | 48px |

## Radius, borders, motion

Source: `data/theme/base.json`.

- Radius: `--radius-none` 0, `--radius-sm` 2px, `--radius-md` 4px. No large radii in the system.
- Borders: `--border-thin` 1px, `--border-focus` 2px. Focus uses `--border-focus` and must stay visible.
- Motion: `--motion-duration-fast` 100ms, `--motion-duration-base` 160ms, `--motion-easing` cubic-bezier(0.2, 0, 0, 1). `prefers-reduced-motion: reduce` zeroes both durations (`apps/web/src/theme/css.ts`).

## Layout

Source: `data/theme/base.json` → `--layout-*`: status bar 1.75rem, sidebar 14rem, content max width 96rem, control height 1.875rem.

## Contrast contract (spec §8.4)

Source: `data/theme/README.md` — enforced by `pnpm check`.

- `fg`, `fg-muted`, `accent`, `success`, `warning`, `danger`, `info`: ≥ 4.5:1 on `bg`, `surface`, `surface-raised`; `fg`/`fg-muted` also on `selection`.
- `border-strong` and every chart color: ≥ 3:1 on `bg`, `surface`, `surface-raised`.
- When an original Kanagawa tone fails, adjust lightness, keep hue, record the original under `adjustments` with the reason (do not invent values).

## Component rules

From `apps/web/src/theme/css.ts`, `apps/web/src/theme/vega.ts` and the base components (`apps/web/src/components/`):

- Every color, size, spacing and font comes from the tokens above. No hard-coded values in components (spec §8.2).
- Charts: transparent background, mono font, view without stroke, grid at `border` color with 0.4 opacity, axis labels/titles in `fg-muted`, legends and text in `fg`, default mark color `accent`. Chart series strictly from the theme chart palette, in order.
- Visible UI text: never hardcoded — always an i18n key present in both `es` and `en` (spec §8.5).
- Status is never conveyed by color alone; pair it with a readable label.
- Theme selection: `:root[data-theme]`; density: `:root[data-density]` (boot script in `index.html`).
