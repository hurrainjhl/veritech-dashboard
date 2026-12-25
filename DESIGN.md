# VERITECH Design System

**Status:** Baseline documented from the existing application. This document preserves the established brand; it is not a rebrand.

## Product and audience

VERITECH is a digital-forensics investigation workspace used by analysts to manage cases, upload and review evidence, inspect extracted artifacts, examine timelines and entity relationships, record notes, and prepare case reports.

The interface should feel like a dependable analyst workstation: calm, precise, legible and practical. It should help an investigator answer three questions quickly: Which case am I working on? What evidence or findings need attention? What is the next useful action?

## Non-negotiable brand rules

- Keep the existing VERITECH logo asset at `/logo.png` and the existing `BrandLogo` component. Do not redraw, recolor, crop into a new mark, replace, or generate a substitute logo.
- Preserve the existing theme choices: Dark, Light and Cyber.
- Preserve the existing navy/slate and gold identity in Dark mode. Do not introduce a new primary palette.
- Use the CSS variables in `frontend/src/index.css` as the runtime color source. Do not hard-code new page-specific palette values where a theme token or semantic status token exists.
- Keep existing typography direction and compact, readable system font unless a measured usability issue justifies a documented change.
- Accent gold is for primary actions, active navigation and restrained emphasis, not for every border, icon or data point.
- Status colors retain their semantic meaning: success, warning, danger and information. Never use color as the only status signal.

## Visual foundations

Runtime source: `frontend/src/index.css`.

### Existing palette

| Token | Existing Dark value | Use |
|---|---|---|
| `--color-background` | `#0F172A` | Application canvas |
| `--color-surface` | `#1E293B` | Sidebar, panels and cards |
| `--color-surface-2` | `#162033` | Nested surfaces and inputs |
| `--color-surface-3` | `#334155` | Elevated/interactive surface |
| `--color-foreground` | `#F8FAFC` | Primary text |
| `--color-muted-foreground` | `#94A3B8` | Secondary text |
| `--color-border` | `#1E293B` | Borders and dividers |
| `--color-gold` | `#F5B041` | Brand accent and primary action |
| `--color-success` | `#22C55E` | Successful/completed state |
| `--color-warning` | `#F59E0B` | Warning/attention |
| `--color-danger` | `#EF4444` | Error/destructive state |
| `--color-info` | `#3B82F6` | Informational state |

Light and Cyber theme values remain owned by the same stylesheet. Components must use semantic tokens so all three themes remain supported.

### Shape, spacing and typography

- Existing base radius token: `--radius: 6px`. Prefer the current restrained radius language; avoid excessive pill shapes and oversized rounded cards.
- Use a consistent spacing rhythm based on the existing Tailwind scale.
- Use sentence case for navigation, headings and actions.
- Keep labels concise and explain technical terms only where an analyst needs the context.
- Use tabular/monospaced numerals for hashes, case IDs, timestamps and other identifiers where it improves scanning.
- Preserve readable contrast and avoid low-contrast decorative text.

## Layout and information hierarchy

- Persistent navigation should be grouped by analyst tasks, not implementation modules.
- Keep active case identity visible and make switching cases predictable.
- Page headers should state the page purpose, active case where relevant, and one clear primary action.
- Put the most decision-useful information first. Secondary details belong in expandable detail panels or lower-priority sections.
- Prefer clear section headings, aligned metrics and compact cards over decorative dashboard tiles.
- Evidence lists and tables should prioritize filename, evidence type, validation/processing state, date, and available source/provenance details.
- Timeline, entity and graph views should provide clear filters, selected-item details and source navigation without inventing relationships or findings.
- Use progressive disclosure for advanced options. Do not expose every control at once.
- Avoid dense multi-column layouts at narrow widths; stack sections and keep primary actions reachable.

## Component and behavior rules

- Reuse the existing layout shell, `Sidebar`, `Header`, `BrandLogo`, shared `Card`, theme context and toast provider before creating new equivalents.
- Interactive controls must be semantic buttons, links, selects or form fields, with visible focus and disabled/busy states.
- Every data-driven view needs stable loading, empty, no-results, partial-error and failure states.
- Error messages should say what failed and provide a useful recovery action when possible.
- Confirm destructive or irreversible actions; do not add confirmations to routine reversible actions.
- Keep search, filters, pagination and selection behavior consistent across related lists.
- Respect reduced-motion preferences and avoid animation that competes with evidence review.
- Preserve keyboard access and responsive use.

## Forensic trust and language

- Distinguish stored evidence, extracted observations, deterministic indicators, model-generated hypotheses and analyst-reviewed conclusions.
- Show provenance and source references where available.
- Never make an unverified metric, risk score, relationship, location, agent completion state or report conclusion look confirmed.
- Use plain, investigator-facing wording. Avoid marketing claims, vague AI-generated filler and internal implementation terms.
- Do not claim legal admissibility, proof of identity, physical presence or intent unless the evidence and workflow actually support the claim.

## Signature design principle

**Quiet precision:** the existing gold accent guides attention to the active case, selected navigation and the next useful action. Everything else stays calm, structured and readable so evidence—not decoration—remains the focus.

## Change control

A durable visual-system change requires:
1. A clear analyst usability reason.
2. An update to this document.
3. A matching change in the runtime token/shared component owner.
4. Verification in Dark, Light and Cyber themes and at a narrow viewport.

Do not change the brand palette or logo as part of page-level redesign work.
