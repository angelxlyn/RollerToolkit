/**
 * Colour data shared by tailwind.config.ts and the theme switcher (src/theme/theme.ts).
 *
 * How theming works: Tailwind's `purple`, `fuchsia`, `violet` and `slate`, plus the `tint-*` dark backgrounds,
 * read CSS variables (`--c-purple-500`, `--tint-0f0b17`, …) that hold "r g b". The theme switcher fills those
 * variables for the chosen theme, so every existing class recolours without touching components.
 *
 * Colours that must NOT follow the theme (rarity colours, app/event icon colours) use the `fixed-*` palettes
 * instead, e.g. `text-fixed-purple-400` for Epic. New UI accents: use purple/fuchsia/violet classes. New dark
 * panel backgrounds: use a `tint-*` colour (or add its hex to TINTS) rather than a raw `bg-[#hex]`.
 */
export const SHADES = ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] as const
export type Shade = typeof SHADES[number]
export type Palette = Record<Shade, string>

// Tailwind's own palettes (copied so the browser code doesn't need tailwindcss)
export const PALETTES = {
  purple:  { 50: '#faf5ff', 100: '#f3e8ff', 200: '#e9d5ff', 300: '#d8b4fe', 400: '#c084fc', 500: '#a855f7', 600: '#9333ea', 700: '#7e22ce', 800: '#6b21a8', 900: '#581c87', 950: '#3b0764' },
  fuchsia: { 50: '#fdf4ff', 100: '#fae8ff', 200: '#f5d0fe', 300: '#f0abfc', 400: '#e879f9', 500: '#d946ef', 600: '#c026d3', 700: '#a21caf', 800: '#86198f', 900: '#701a75', 950: '#4a044e' },
  violet:  { 50: '#f5f3ff', 100: '#ede9fe', 200: '#ddd6fe', 300: '#c4b5fd', 400: '#a78bfa', 500: '#8b5cf6', 600: '#7c3aed', 700: '#6d28d9', 800: '#5b21b6', 900: '#4c1d95', 950: '#2e1065' },
  blue:    { 50: '#eff6ff', 100: '#dbeafe', 200: '#bfdbfe', 300: '#93c5fd', 400: '#60a5fa', 500: '#3b82f6', 600: '#2563eb', 700: '#1d4ed8', 800: '#1e40af', 900: '#1e3a8a', 950: '#172554' },
  sky:     { 50: '#f0f9ff', 100: '#e0f2fe', 200: '#bae6fd', 300: '#7dd3fc', 400: '#38bdf8', 500: '#0ea5e9', 600: '#0284c7', 700: '#0369a1', 800: '#075985', 900: '#0c4a6e', 950: '#082f49' },
  cyan:    { 50: '#ecfeff', 100: '#cffafe', 200: '#a5f3fc', 300: '#67e8f9', 400: '#22d3ee', 500: '#06b6d4', 600: '#0891b2', 700: '#0e7490', 800: '#155e75', 900: '#164e63', 950: '#083344' },
  teal:    { 50: '#f0fdfa', 100: '#ccfbf1', 200: '#99f6e4', 300: '#5eead4', 400: '#2dd4bf', 500: '#14b8a6', 600: '#0d9488', 700: '#0f766e', 800: '#115e59', 900: '#134e4a', 950: '#042f2e' },
  emerald: { 50: '#ecfdf5', 100: '#d1fae5', 200: '#a7f3d0', 300: '#6ee7b7', 400: '#34d399', 500: '#10b981', 600: '#059669', 700: '#047857', 800: '#065f46', 900: '#064e3b', 950: '#022c22' },
  rose:    { 50: '#fff1f2', 100: '#ffe4e6', 200: '#fecdd3', 300: '#fda4af', 400: '#fb7185', 500: '#f43f5e', 600: '#e11d48', 700: '#be123c', 800: '#9f1239', 900: '#881337', 950: '#4c0519' },
  pink:    { 50: '#fdf2f8', 100: '#fce7f3', 200: '#fbcfe8', 300: '#f9a8d4', 400: '#f472b6', 500: '#ec4899', 600: '#db2777', 700: '#be185d', 800: '#9d174d', 900: '#831843', 950: '#500724' },
  orange:  { 50: '#fff7ed', 100: '#ffedd5', 200: '#fed7aa', 300: '#fdba74', 400: '#fb923c', 500: '#f97316', 600: '#ea580c', 700: '#c2410c', 800: '#9a3412', 900: '#7c2d12', 950: '#431407' },
  amber:   { 50: '#fffbeb', 100: '#fef3c7', 200: '#fde68a', 300: '#fcd34d', 400: '#fbbf24', 500: '#f59e0b', 600: '#d97706', 700: '#b45309', 800: '#92400e', 900: '#78350f', 950: '#451a03' },
} satisfies Record<string, Palette>

/** the site's greys, tinted purple (the theme turns their tint to its own colour) */
export const BASE_SLATE: Palette = {
  50: '#f8f7fb', 100: '#f1eef6', 200: '#e3ddee', 300: '#cbc2dc', 400: '#a89cc0', 500: '#7f7299',
  600: '#5d5177', 700: '#3f3558', 800: '#2a2240', 900: '#1a1429', 950: '#0e0a18',
}

/** the dark purple backgrounds used around the site; class `bg-tint-1a1328` etc. (the theme re-tints them) */
export const TINTS = [
  '0a0710', '0c0814', '0f0b17', '100c19', '100d18', '120a24', '120d20', '120e1c', '130d1f', '140a2e', '140e21',
  '140f20', '14111f', '14121f', '151126', '161020', '16111f', '171024', '171225', '1a0f30', '1a1328', '1a1528',
  '1b1033', '1b1830', '1d1730', '1e1b2e', '201734', '21182f', '241a3d', '241c38', '241d3e', '24203a', '2a2140',
  '2a2347', '2a2442', '2a2742', '2b2541', '2e2150', '3a2560',
] as const

/** Tailwind colour value reading a variable that holds "r g b" (keeps opacity modifiers like /50 working) */
export const cssVar = (name: string) => `rgb(var(--${name}) / <alpha-value>)`
export const varScale = (prefix: string) => Object.fromEntries(SHADES.map(s => [s, cssVar(`${prefix}-${s}`)]))
