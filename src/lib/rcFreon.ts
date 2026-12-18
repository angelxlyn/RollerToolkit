import { rcImg } from './rcImage'
import { jsonChunks } from './rcRacks'

/**
 * The Freon event (RollerCoin's cooling system): the event's dates, how to get freon, the cooling system's
 * levels and its six modules with every level's value, price and unlock rule. Only what's the same for every
 * player is kept (a player's own levels, freon and hamsters on duty are left out).
 */

export interface FreonModuleLevel {
  level: number
  /** the module's value at this level, as RollerCoin sends it (see freonValue) */
  value: number
  /** price in RLT */
  price: number
  xp: number
  color: string | null
  /** the second colour of the level's fill (RollerCoin's tiles fade from color to this) */
  gradient: string | null
  /** other modules that must reach a level first ("Ham Platforms lvl 2") */
  requires: { module: string; level: number }[]
}
export interface FreonModule { id: string; type: string; title: string; description: string; levels: FreonModuleLevel[] }
export interface FreonSystemLevel { level: number; xp: number; freonLimit: number; station: string | null }
export interface FreonData {
  id: string | null
  name: string
  start: string | null
  end: string | null
  howToGet: { text: string; link: string | null }[]
  levels: FreonSystemLevel[]
  modules: FreonModule[]
}

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || '') : '')

export function parseFreon(textIn: string): FreonData {
  const chunks = jsonChunks(textIn).map(c => (isObj(c) && 'data' in c ? c.data : c))
  const d = chunks.find(c => isObj(c) && (isObj(c.freon_event) || Array.isArray(c.cooling_systems))) as Obj | undefined
  if (!d) {
    if (chunks.some(c => isObj(c) && 'cooling_systems_level' in c)) throw new Error("That's your own cooling system (your levels and freon). Paste the freon event config instead: it has \"freon_event\" and \"cooling_systems\" in it.")
    throw new Error('Paste the freon event config Response (it has "freon_event" and "cooling_systems" in it).')
  }
  const ev: Obj = isObj(d.freon_event) ? d.freon_event : {}
  const system: Obj = (Array.isArray(d.cooling_systems) ? d.cooling_systems.find(isObj) : null) ?? {}
  const rawModules: Obj[] = (Array.isArray(system.cooling_systems_modules) ? system.cooling_systems_modules : []).filter(isObj)
  const titleOf = new Map(rawModules.map(m => [String(m._id), text(m.title)]))
  return {
    id: ev._id ? String(ev._id) : null,
    name: text(ev.title) || 'Freon Event',
    start: typeof ev.date_from === 'string' ? ev.date_from : null,
    end: typeof ev.date_to === 'string' ? ev.date_to : null,
    howToGet: (Array.isArray(ev.how_to_get) ? ev.how_to_get : []).filter(isObj)
      .map((h: Obj) => ({ text: text(h.text), link: typeof h.link === 'string' && h.link ? h.link : null })).filter((h: { text: string }) => h.text),
    levels: (Array.isArray(system.cooling_systems_levels) ? system.cooling_systems_levels : []).filter(isObj).map((l: Obj) => ({
      level: n(l.level) ?? 0,
      xp: n(l.xp_required) ?? 0,
      freonLimit: (n(l.freon_limit) ?? 0) / 1e6,   // freon comes in millionths, like RLT
      station: typeof l.media?.station_url === 'string' ? rcImg(l.media.station_url) : null,   // through our proxy: Brave's shields block RollerCoin's own host
    })).sort((a: FreonSystemLevel, b: FreonSystemLevel) => a.level - b.level),
    modules: rawModules.map(m => ({
      id: String(m._id ?? m.type),
      type: String(m.type ?? ''),
      title: text(m.title) || String(m.type ?? 'Module'),
      description: text(m.description),
      levels: (Array.isArray(m.cooling_systems_modules_levels) ? m.cooling_systems_modules_levels : []).filter(isObj).map((l: Obj) => ({
        level: n(l.level) ?? 0,
        value: n(l.value) ?? 0,
        price: (n(l.price_info?.price) ?? 0) / 1e6,
        xp: n(l.xp_reward) ?? 0,
        color: typeof l.display_config?.hex_color === 'string' ? l.display_config.hex_color : null,
        gradient: typeof l.display_config?.gradient === 'string' && l.display_config.gradient.trim() ? l.display_config.gradient.trim() : null,
        requires: (Array.isArray(l.required_modules_levels) ? l.required_modules_levels : []).filter(isObj)
          .map((r: Obj) => ({ module: titleOf.get(String(r.modules_id)) ?? 'another module', level: n(r.level) ?? 0 })),
      })).sort((a: FreonModuleLevel, b: FreonModuleLevel) => a.level - b.level),
    })),
  }
}

/** how a module's value reads: percentages come in hundredths (10000 = 100%), times in hours */
export function freonValue(type: string, value: number): string {
  const pct = (x: number) => `${(x / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
  switch (type) {
    case 'pets_platforms_count': return value ? `+${value} slot${value === 1 ? '' : 's'}` : 'none'
    case 'pets_efficiency_percent': return pct(value)
    case 'pets_active_time_hours': return `${value}h`
    case 'freon_leakage_rate': return pct(value)
    case 'freon_leakage_speed': return `every ${value}h`
    case 'freon_load_efficiency': return value ? `+${pct(value)}` : '0%'
    default: return value.toLocaleString()
  }
}
