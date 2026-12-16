# Design — Prompt-to-App Studio

## Direction & Layout

**Purpose.** A working surface where a natural-language request becomes a running web app on the same screen. The first visual signal is the *prompt composer floating on warm paper*, flanked by the live agent timeline and the preview stage — the product shape is legible before any interaction.

**Mood.** Calm, editorial, quietly premium. It should feel like a well-made instrument, not a control room. It must not feel neon, futuristic, or dashboard-cluttered.

**Defining idea.** Three coexisting verticals on one screen: the conversation (left), the machine's reasoning (middle), the result (right). The right column is the largest because the result is the argument.

**Reference.** None supplied; derived from the product brief (atoms.dev product shape) and the theme tokens. No external reference image was inspected.

**Layout.**
- Header 56px, hairline bottom border, three zones: mark + product name, current app title, actions (history, new).
- Body is a 3-column grid: `340px | 300px | minmax(0,1fr)` at ≥1440px; `300px | 264px | 1fr` at 1024–1440px; single column stack below 1024px with the preview first after the stage ribbon.
- Content max width is unbounded (this is an app shell, not a marketing page); gutters are 20px inside each column, 12px between columns.
- Each column scrolls independently; the composer is pinned to the bottom of the left column.
- Section spacing inside columns: 20px between blocks, 12px inside cards.

**Responsive.** ≥1440 full three columns. 1024–1440 keeps three columns, narrows the middle and tightens type by one step. <1024 stacks: header → horizontal stage ribbon → preview → conversation → composer. At 390px the preview keeps a 16:10 frame and the toolbar collapses to icon buttons.

**Do.** Keep the accent to ≤3 visible instances per screen. Let whitespace and type carry hierarchy. Use hairline borders plus one soft shadow layer, never both heavy.
**Don't.** No second accent color, no gradient text, no glassmorphism, no card lift/scale on hover, no sharp corners below 12px radius, no decorative monospace.

## Tokens

Colors (all via semantic CSS variables in `src/index.css`, never raw hex in components):
- `--background` `hsl(66 24% 90%)` warm paper — the canvas.
- `--card` `hsl(80 20% 96%)` lighter paper — panels and the composer.
- `--foreground` `hsl(0 0% 8%)` ink — all primary text.
- `--muted-foreground` `hsl(40 4% 40%)` — secondary copy (≥4.5:1 on card).
- `--accent` `hsl(351 85% 63%)` coral — current stage indicator, primary submit, failed badge, focus ring only.
- `--border` `hsl(60 8% 78%)` hairline.
- `--primary` ink — the main submit button uses ink, not coral, so coral stays scarce.
- Dark inversion `hsl(0 0% 8%)` — used for the code surface and the preview toolbar.

Typography:
- Sans `Roboto` (400/500/700) for everything functional. Display: 26px/1.15/700 with -0.02em tracking for the app title in preview; section headings 14px/1.4/600 uppercase-ish tracked eyebrows at 11px/0.14em.
- Serif `Libre Caslon Text` reserved for the one editorial line in the empty state.
- Mono `Roboto Mono` only for code and numeric metrics.

Spacing & shapes: 4px base scale. Radii — composer and preview frame `--radius` (16px), inner cards 12px, chips/pills 999px, buttons 10px. Icon buttons 32px square, 8px radius. 44px minimum touch target on mobile.

Elevation: `--shadow-sm` for panels, `--shadow-md` for the composer, `--shadow-lg` for overlays. Hairline border on every panel; only the composer adds a shadow on top of a border.

## Shared Patterns & States

- **Composer** — textarea (auto-grow, 3 rows min), example chips row, submit button with ink fill and coral focus ring. Disabled when empty or busy. Error text sits under the field, 12px, `--destructive`, fades in 200ms.
- **Stage row** — 24px status dot (idle ring / pulsing coral / ink check / red cross), title 13px semibold, summary 12px muted, one-line clamp. Completed rows keep their summary.
- **Preview frame** — hairline border, 16px radius, dark toolbar with viewport toggle, refresh, fullscreen, code toggle. Empty state uses the serif line plus one sentence of instruction.
- **Code surface** — dark inverted panel, mono 12px/1.7, line-number gutter, copy and download buttons.
- **Messages** — user turns are right-aligned pills on `--secondary`; assistant summaries are plain text with an ink left rule.
- **States** — hover shifts border to `--foreground/25` only; focus adds a 2px coral ring with 2px offset; loading shows the running stage plus skeleton lines; failure shows the reason text and a retry button in place.
- **Motion** — 150–250ms, `ease-out`. Stage transitions fade the dot's color, no layout shift. No bounce. Under `prefers-reduced-motion` all animation collapses to opacity-only.
- **Accessibility** — every icon button has an `aria-label`, the timeline is an `ol` with `aria-current="step"`, the preview iframe has a title, focus is never removed, and text on dark surfaces uses `--card`-level contrast.

## Media

No photography: this is an operational surface, and imagery would compete with the product's own output — the generated app inside the preview frame *is* the visual. Icons come from `lucide-react` at 16px. No abstract gradients or SVG substitutes are used as decoration.
