# DESIGN.md — Drawy

## Design Read

Reading this as: Collaborative whiteboard and creative workspace landing page for developers, designers, and small teams, in a warm studio-sketchbook editorial style grounded in Drawy's default Butter theme (while adapting natively across all six Astryx themes), dial `ENERGY 2 / RHYTHM 3 / MOTION 2`.

## Dials

- **ENERGY: 2** — Confident, tactile studio presence without shouting.
- **RHYTHM: 3** — Distinct compositional shifts across sections (asymmetric split hero, interactive theme ribbon, 1+3 spotlight/list, 2-column technical band, full-width closing band).
- **MOTION: 2** — Purposeful interactive drawing feedback, stroke-underline reveal, and theme transitions, respecting `prefers-reduced-motion: reduce` with zero endless loops.

## Identity & Motif

- **Core Identity**: A living Excalidraw sketchbook where people and agents draw together. Every surface feels tactile and ink-drawn rather than generic glass SaaS.
- **Identity Motif**: Hand-drawn pen-nib marks, rough-stroked SVG underlines, and an authentic interactive Excalidraw-style mini-sketchpad built directly into the hero stage.

## Palette & Theme Architecture

- **Active Palette Cap**: 2 core neutrals (`--color-background-body`, `--color-background-card` / `--color-text-primary`) + 1 deliberate accent (`--color-accent` — `#225BFF` cobalt ink in Butter light, `#FDEE8C` warm buttercream in Butter dark), adapting automatically when the visitor switches between `Butter`, `Neutral`, `Matcha`, `Stone`, `Y2K`, and `Gothic`.
- **Contrast Floor**: All text meets WCAG AA (`>= 4.5:1` normal text, `>= 3.0:1` large text and non-text UI boundaries) in both light and dark modes.
- **No Unmotivated Glows or Gradients**: No radial orbs behind the hero, no rainbow/blue-purple gradients.

## Typography

- **Body & Headings**: `Outfit` (Butter), `Fustat` (Gothic), and each Astryx theme's bundled font family (`DM Sans`, etc.) for geometric clarity alongside hand-drawn graphics.
- **Display Accent**: `Sarina` (Butter) and `Manufacturing Consent` (Gothic) applied selectively on display-scale signature accents so the hero carries unmistakable personality without hurting scanability.
- **Code / Technical Routes**: `JetBrains Mono` reserved strictly for real route/endpoint identifiers such as `/mcp` and `.excalidraw`.
- **Fluid Scale**: `clamp()` sizing on display/hero headlines so mobile and desktop viewports keep balanced proportions.

## Elevation, Radii & Spacing

- **Radii**: `--radius-element` (`8px`) for buttons and toolbar controls, `--radius-container` (`12px`) for cards and panels, `--radius-page` (`24px`) for the hero sketchpad frame.
- **Elevation**: Shadow (`--shadow-high`) reserved for the interactive hero sketchpad stage as the focal object; supporting sections stay flat on surface/body tokens with crisp `1px` `--color-border` divisions.
- **Spacing Rhythm**: Tight, mobile-first vertical spacing (`py-8` to `py-12` on phone, expanding to asymmetric editorial breathing room on desktop) with `>= 44px` touch targets on all interactive controls.
