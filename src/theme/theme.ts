import { BASE_SLATE, PALETTES, SHADES, TINTS, type Palette } from './palette'
import { readPref } from '../desktop/prefs'

/**
 * Colour themes. Each picks a main accent (fills Tailwind's `purple`), a bright second accent (`fuchsia`), and
 * how far to turn the purple tint of the greys and dark backgrounds (`slate`, `violet`, `tint-*`).
 */
export type ThemeId = 'purple' | 'blue' | 'cyan' | 'emerald' | 'rose' | 'orange'
type Theme = { id: ThemeId; name: string; main: Palette; second: Palette; hue: number; sat?: number }

export const THEMES: Theme[] = [
  { id: 'purple',  name: 'Purple',  main: PALETTES.purple,  second: PALETTES.fuchsia, hue: 271 },
  { id: 'blue',    name: 'Blue',    main: PALETTES.blue,    second: PALETTES.sky,     hue: 220 },
  { id: 'cyan',    name: 'Cyan',    main: PALETTES.cyan,    second: PALETTES.teal,    hue: 196, sat: 0.85 },
  { id: 'emerald', name: 'Emerald', main: PALETTES.emerald, second: PALETTES.teal,    hue: 162, sat: 0.7 },
  { id: 'rose',    name: 'Rose',    main: PALETTES.rose,    second: PALETTES.pink,    hue: 345, sat: 0.8 },
  { id: 'orange',  name: 'Orange',  main: PALETTES.orange,  second: PALETTES.amber,   hue: 25,  sat: 0.6 },
]
export const DEFAULT_THEME: ThemeId = 'purple'
export const PREF_THEME = 'rt_theme'
const BASE_HUE = 271 // the hue the site's greys and backgrounds were drawn around

const hexRgb = (hex: string) => {
  const h = hex.replace('#', '')
  return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))
}
/** "r g b" of a colour with its hue turned by `shift` degrees and its saturation scaled */
function turn(hex: string, shift: number, satK = 1): string {
  if (!shift && satK === 1) return hexRgb(hex).join(' ')
  const [r, g, b] = hexRgb(hex).map(v => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  let h = 0, s = 0
  if (d) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
    h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4
    h *= 60
  }
  h = (((h + shift) % 360) + 360) % 360
  s = Math.min(1, s * satK)
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [r1, g1, b1].map(v => Math.round((v + m) * 255)).join(' ')
}

export const themeById = (id: string | null | undefined) => THEMES.find(t => t.id === id) ?? THEMES[0]

/** Fill the colour variables for a theme (call before the first render, and whenever the choice changes). */
export function applyTheme(id: string | null | undefined) {
  const t = themeById(id)
  const shift = t.hue - BASE_HUE, sat = t.sat ?? 1
  const root = document.documentElement, st = root.style
  for (const s of SHADES) {
    st.setProperty(`--c-purple-${s}`, turn(t.main[s], 0))
    st.setProperty(`--c-fuchsia-${s}`, turn(t.second[s], 0))
    st.setProperty(`--c-violet-${s}`, turn(PALETTES.violet[s], shift))
    st.setProperty(`--c-slate-${s}`, turn(BASE_SLATE[s], shift, sat))
  }
  for (const hex of TINTS) st.setProperty(`--tint-${hex}`, turn(hex, shift, sat))
  st.setProperty('--hue-shift', `${shift}deg`)
  st.setProperty('--theme-sat', String(sat))
  root.dataset.theme = t.id
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.main[500])
}

/** apply the saved theme (from main.tsx, before React renders, so there's no purple flash) */
export function applySavedTheme() {
  applyTheme(readPref<string>(PREF_THEME, DEFAULT_THEME))
  // another tab changed it: follow along
  window.addEventListener('storage', e => { if (e.key === PREF_THEME) applyTheme(readPref<string>(PREF_THEME, DEFAULT_THEME)) })
}

/** a theme colour as a CSS colour string, for canvas drawing (`themeColor('c-purple-300')`, `themeColor('tint-1a1328')`) */
export function themeColor(name: string, alpha = 1) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim()
  return v ? `rgb(${v} / ${alpha})` : '#000'
}
