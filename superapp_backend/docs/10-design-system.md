# 10 — Design System

> Visual tokens, 60-30-10 color hierarchy, typography, and dark mode standards defined in [globals.css](../../superapp_backoffice/src/app/globals.css).

---

## 1. Brand & Semantic Color Palette (Green Gold)

### Brand & Accent Scales
- **Brand Primary (`--color-brand-500`):** `#58761B` (range `#D4E59C` `50` → `#0A1C0E` `950`)
- **Accent Highlight (`--color-accent-500`):** `#D99201` (range `#FDF3CB` `50` → `#331E00` `950`)

### 60-30-10 Semantic Hierarchy

| Role | Token | Light Mode | Dark Mode (`.dark`) |
|---|---|---|---|
| **60% Canvas Base** | `--bg-dominant` | `#FAFAFA` | `#090B0A` |
| **30% Surface / Cards** | `--bg-surface` | `#FFFFFF` | `#0F172A` (`slate-900`) |
| **30% Muted Panels** | `--bg-surface-muted` | `#F8FAFC` | `#1E293B` (`slate-800`) |
| **30% Borders** | `--border-subtle` | `#E2E8F0` | `#1E293B` |
| **30% Primary Text** | `--text-primary` | `#0F172A` | `#F8FAFC` |
| **30% Secondary Text** | `--text-secondary` | `#475569` | `#CBD5E1` |
| **30% Muted Metadata** | `--text-muted` | `#94A3B8` | `#64748B` |
| **10% Primary CTA** | `--color-accent-action` | `#58761B` | `#6D8B2C` |
| **10% Warning / Alert** | `--color-accent-highlight` | `#D99201` | `#E6A71C` |

---

## 2. Typography

- **Sans (`--font-sans`):** `var(--font-google-sans)`, system UI fallback (`14px` base, `line-height: 1.5`, antialiased).
- **Mono (`--font-mono`):** `var(--font-jetbrains-mono)`, monospace fallback for IDs, tokens, logs, and code snippets.

---

## 3. UI & Responsive Rules

- **Dark Mode:** Class-based (`@variant dark (&:where(.dark, .dark *))`) with elevated slate contrast for body text and disabled/readonly inputs.
- **Responsive Design:** Mobile-first Tailwind CSS v4 breakpoints (`sm`, `md`, `lg`, `xl`) across Backoffice tables, forms, and navigation drawers.
