import { jsonChunks } from './rcRacks'
import { hamsterIconUrl } from './hamsterIcons'

/**
 * Hamsters ("pets" in RollerCoin's API) and Expeditions.
 *
 * Responses (login-only, pasted as text; Response bodies only, never request headers):
 *   pets/sets             { sets: [{ _id, title, media.preview_url, levels: [{ level, extra_characteristics: [{type,value}],
 *                                     condition_to_receive: { type: 'unique_pet', amount } }], pets: [{ _id, title, idle_url }] }] }
 *   gym/hamsters-list     { pets: [{ pets_id, users_pets_id, name, title, level, characteristics: { health|strength|luck: { default, max } },
 *                                     extra_characteristics, ultimate_abilities, pet_passive_abilities_groups, passive_abilities_groups, skins, media }] }
 *   pets/user-pets        { items: [{ users_pets_id, name, level, media.preview.idle_url, extra_characteristics,
 *                                     ultimate_abilities, passive_abilities_groups, set: { is_in_set, sets_modificators } }] }   (no stats)
 *   expeditions/list      [{ id, title, duration_seconds, display_parameters: { difficulty, loot_chance, loot_value: { amount, max } }, media }]
 *
 * Survival chance, from RollerCoin's "Dev. Diaries Vol.18" (rollercoin.com/blog/dev-diaries-vol18):
 *   final = basic chance (from the stats sum) + difficulty influence + survive abilities, capped at 100%.
 *   The blog's table (50 → 20.38%, 150 → 33.83%, 200 → 47.75%, 250 → 66.47%, 300 → 90%) is matched to
 *   within 0.06% by   20 + 70 × ((sum − 30) / 270)²   (min 20%, max 90%).
 *   Update (rollercoin.com/blog/expedition-survival-chance-update, Dec 2026): up to 250 unchanged; the 90% cap
 *   at 300 is replaced by 66.47% at 250 → 85% at 300 → 92% at 450, in straight lines (the blog's table:
 *   275 → 75.74%, 325 → 86.17%, 350 → 87.33%, 400 → 89.67%). NEW_SURVIVAL switches between the two.
 *   Difficulty 1 → +5%, 10 → −5%, evenly in between.
 * Trip time, from RollerCoin's own page code: duration × (1 − speed% / 100), speed% = speed − negative speed
 *   + set speed, at most 80%; the high-risk-high-reward ultimate multiplies it.
 * Generations (RollerCoin blog): Gen 2 began with Ultimate Abilities (Plague Dancer), Gen 3 with the
 *   Abilities Builder (Uncl'Azoth); Gen 1 has neither.
 */

export type StatKey = 'health' | 'strength' | 'luck'
export const STATS: StatKey[] = ['health', 'strength', 'luck']
export type Stats = Record<StatKey, number>
export const STAT_MAX = 150
export const ABILITY_BUILDER_ICON = hamsterIconUrl('ability_builder')

export interface Ultimate { code: string; effect: number; targetCount: number; energy: number; title?: string }
export interface BuilderLevelValue { level: number; value: number }
export interface BuilderEffect {
  code: string
  value: number
  /** % chance it happens, when not always (Lucky Haul: 10% chance of loot +400%, i.e. ×5) */
  probability?: number
  type?: 'buff' | 'debuff'
  title?: string
  levelValues?: BuilderLevelValue[]
  allowedItems?: string[]
}
export interface BuilderOption {
  code: string
  value: number
  probability?: number
  level?: number
  allowedItems?: string[]
  title?: string
  levelValues?: BuilderLevelValue[]
  effects?: BuilderEffect[]
}
/**
 * One Ability Builder slot. `builds`: pick one build, each with a buff and a debuff (Cuscuz).
 * `abilities`: pick one ability, whose value grows with the hamster's level (Uncl'Azoth).
 */
export interface BuilderSlot { slot: number; options: BuilderOption[]; title?: string; kind?: 'builds' | 'abilities' }

/** a hamster type (the same for every player) */
export interface Hamster {
  id: string                 // pets_id, or "slug:<name>" until one is known
  slug: string | null        // folder name in the picture links, e.g. "birthday_bob"
  name: string
  image: string | null
  setId: string | null
  gen: 1 | 2 | 3 | null      // admin can override; otherwise worked out from abilities
  genManual?: boolean
  /** stats at the level it starts at (usually 1); +1 point per level after that */
  base: Stats | null
  baseLevel: number
  baseManual?: boolean
  extras: Record<string, number>       // passive bonuses, e.g. speed_percent: 50
  lootItems: string[]                  // what loot_percent applies to
  ultimates: Ultimate[]
  builder: BuilderSlot[]
  /** abilities seen in a hamster paste (not just its name in the sets list) */
  detailed?: boolean
  background: string | null
  skins: { level: number; image: string }[]
  /** RollerCoin blog post about this hamster (its details before/when it's released); set by an admin */
  blog?: string | null
  /** release day (YYYY-MM-DD); no longer set in admin (the order below replaced it), kept for older rows */
  released?: string | null
  /** its place in the release order (1 = oldest), set by an admin; empty → after those, by RollerCoin's id */
  order?: number | null
}

/** a one-time reward for reaching a set level; money is in whole coins (RollerCoin sends millionths) */
export interface SetReward { type: string; currency?: string; amount: number; itemId?: string }
export interface SetLevel { level: number; need: number; bonuses: { type: string; value: number }[]; rewards?: SetReward[] }
export interface PetSet { id: string; name: string; image: string | null; levels: SetLevel[]; members: string[] }
export interface Expedition {
  id: string; name: string; seconds: number; difficulty: number; lootChance: number; lootValue: number; image: string | null; tag: string | null
  sort?: number | null   // RollerCoin's own order of the maps (its "sort"); the site lists them the same way
}
/** the maps in RollerCoin's order (its sort), unknown last */
export const byRcOrder = (a: Expedition, b: Expedition) => (a.sort ?? 9999) - (b.sort ?? 9999) || a.name.localeCompare(b.name)

export interface HamsterDb { hamsters: Record<string, Hamster>; sets: PetSet[]; expeditions: Expedition[]; updatedAt: string | null }
export const EMPTY_DB: HamsterDb = { hamsters: {}, sets: [], expeditions: [], updatedAt: null }
export const nonZeroExtras = (extras: Record<string, number> | null | undefined): Record<string, number> =>
  Object.fromEntries(Object.entries(extras ?? {}).filter(([, value]) => Number.isFinite(value) && value !== 0))

/** one player's own hamster */
export interface MyHamster {
  uid: string                // users_pets_id, or a local id
  hamsterId: string
  name: string
  level: number
  setBonuses: { type: string; value: number }[] | null   // from a paste (sets_modificators)
}

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || Object.values(v).find(x => typeof x === 'string' && x) || '') : '')
const slugOf = (url: unknown) => (typeof url === 'string' ? url.match(/\/pets\/([^/]+)\//)?.[1] ?? null : null)
const abs = (url: unknown) => (typeof url !== 'string' || !url ? null : url.startsWith('http') ? url : `https://static.rollercoin.com/${url.replace(/^\//, '')}`)
const sum = (s: Stats) => s.health + s.strength + s.luck

function extrasOf(o: Obj): { extras: Record<string, number>; loot: string[] } {
  const extras: Record<string, number> = {}
  let loot: string[] = []
  const raw = o.extra_characteristics
  const entries = Array.isArray(raw)
    ? raw.filter(isObj).map((entry: Obj) => [text(entry.type) || text(entry.code) || '', entry] as const)
    : isObj(raw) ? Object.entries(raw) : []
  for (const [k, v] of entries) {
    if (!k) continue
    const x = n(isObj(v) ? v.value : v)
    if (x != null && x !== 0) extras[k] = x
    // Lucky Charge (Krampus): its value is just "full charge" (1); what matters is its chance, kept instead (15 = 15%)
    if (k === 'lucky_charge' && isObj(v) && n(v.probability) != null) extras[k] = n(v.probability)!
    if (k === 'loot_percent' && isObj(v) && Array.isArray(v.allowed_items)) loot = v.allowed_items
  }
  return { extras, loot }
}
const ultimatesOf = (o: Obj): Ultimate[] => (Array.isArray(o.ultimate_abilities) ? o.ultimate_abilities : []).filter(isObj)
  .map((u: Obj) => ({
    code: String(u.code ?? ''),
    effect: n(u.effect_value) ?? 0,
    targetCount: n(u.target_count) ?? 0,
    energy: n(u.required_energy) ?? 0,
    ...(text(u.type?.title) || text(u.title) ? { title: text(u.type?.title) || text(u.title) } : {}),
  }))
const levelValuesOf = (o: Obj): BuilderLevelValue[] => {
  const raw = o.level_values ?? o.values_by_level ?? o.value_by_level ?? o.levels
  const levelNumber = (value: unknown) => {
    const direct = n(value)
    if (direct != null) return direct
    const label = String(value ?? '')
    if (/basic/i.test(label)) return 1
    const digits = label.match(/\d+(?:\.\d+)?/)
    return digits ? n(digits[0]) : null
  }
  const entries = Array.isArray(raw)
    ? raw.filter(isObj).map((entry: Obj) => ({ level: levelNumber(entry.level), value: n(entry.value ?? entry.effect_value ?? entry.amount) }))
    : isObj(raw)
      ? Object.entries(raw).map(([level, value]) => ({ level: levelNumber(level), value: n(isObj(value) ? value.value ?? value.effect_value ?? value.amount : value) }))
      : []
  return entries.filter((entry): entry is BuilderLevelValue => entry.level != null && entry.value != null)
    .sort((a, b) => a.level - b.level)
}
/**
 * One Ability Builder slot holds alternative builds; each build is a buff and a debuff that apply together.
 * RollerCoin sends one group per build (several groups can share a slot, each listing its buff and debuff).
 * Older imports turned each group into its own slot and each buff/debuff into its own build: put those
 * back together (a slot entry whose choices are single effects mixing buffs and debuffs is one build),
 * and merge entries that share a slot number.
 */
export function regroupBuilder(slots: BuilderSlot[] | null | undefined): BuilderSlot[] {
  const typeOf = (e: BuilderEffect) => e.type ?? (e.code.startsWith('negative_') ? 'debuff' : 'buff')
  const bySlot = new Map<number, BuilderOption[]>()
  const meta = new Map<number, Pick<BuilderSlot, 'title' | 'kind'>>()   // the slot's name and type are kept
  for (const entry of slots ?? []) {
    const options = entry.options ?? []
    const effects = options.map(builderEffects)
    const types = new Set(effects.flat().map(typeOf))
    if (entry.title || entry.kind) meta.set(entry.slot, { ...meta.get(entry.slot), ...(entry.title ? { title: entry.title } : {}), ...(entry.kind ? { kind: entry.kind } : {}) })
    const isOneBuild = entry.kind !== 'abilities' && options.length >= 2 && effects.every(list => list.length === 1) && types.has('buff') && types.has('debuff')
    const builds: BuilderOption[] = isOneBuild ? [{
      code: effects[0][0].code,
      value: effects[0][0].value,
      ...(options[0].level != null ? { level: options[0].level } : {}),
      effects: effects.flat().map(e => ({ ...e, type: typeOf(e) })),
    }] : options
    bySlot.set(entry.slot, [...(bySlot.get(entry.slot) ?? []), ...builds])
  }
  return [...bySlot.entries()].sort((a, b) => a[0] - b[0]).map(([slot, options]) => ({
    slot,
    ...meta.get(slot),
    options: options.map((option, index) => ({ ...option, title: /^Build \d+$/.test(option.title ?? '') || !option.title ? `Build ${index + 1}` : option.title })),
  }))
}

const builderOf = (o: Obj): BuilderSlot[] => regroupBuilder(builderGroupsOf(o))
const builderGroupsOf = (o: Obj): BuilderSlot[] => {
  const titles = new Map<string, string>()
  const catalogGroups = Array.isArray(o.pet_passive_abilities_groups) ? o.pet_passive_abilities_groups.filter(isObj) : []
  for (const group of catalogGroups) {
    for (const ability of Array.isArray(group?.abilities) ? group.abilities : []) {
      if (ability?.code) {
        const title = text(ability.type?.title) || text(ability.title)
        if (title) titles.set(String(ability.code), title)
      }
    }
  }
  const groups = catalogGroups.length
    ? catalogGroups.map((group: Obj, index: number) => ({
      ...group,
      slot_index: group.slot_index ?? group.slot ?? index,
      passive_abilities_group: group.abilities ?? group.passive_abilities_group ?? group.options ?? [],
    }))
    : Array.isArray(o.passive_abilities_groups) ? o.passive_abilities_groups.filter(isObj) : []
  return groups.map((group: Obj) => ({
      slot: n(group.slot_index) ?? 0,
      options: (Array.isArray(group.passive_abilities_group) ? group.passive_abilities_group : []).filter(isObj).map((ability: Obj, index: number) => {
        const code = String(ability.code ?? '')
        const title = text(ability.type?.title) || text(ability.title) || titles.get(code)
        const nestedEffects = Array.isArray(ability.effects)
          ? ability.effects.filter(isObj)
          : (['buff', 'debuff'] as const).filter(type => isObj(ability[type])).map(type => ({ ...ability[type], type }))
        const values = levelValuesOf(ability)
        const effects = nestedEffects.length ? nestedEffects.map((effect: Obj) => {
          const effectCode = String(effect.code ?? '')
          const effectType = text(effect.type?.title) || text(effect.type)
          const effectValues = levelValuesOf(effect)
          const effectTitle = text(effect.title) || titles.get(effectCode)
          return {
            code: effectCode,
            value: n(effect.value) ?? effectValues.find(point => point.level === 1)?.value ?? 0,
            ...(/debuff/i.test(effectType) ? { type: 'debuff' as const }
              : /buff/i.test(effectType) ? { type: 'buff' as const } : {}),
            ...(effectTitle ? { title: effectTitle } : {}),
            ...(effectValues.length ? { levelValues: effectValues } : {}),
            ...(Array.isArray(effect.allowed_items) ? { allowedItems: effect.allowed_items.map(String) } : {}),
            ...(n(effect.probability) != null && n(effect.probability)! < 100 ? { probability: n(effect.probability)! } : {}),
          }
        }) : [{
          code,
          value: n(ability.value) ?? values.find(point => point.level === 1)?.value ?? 0,
          ...(code.startsWith('negative_') ? { type: 'debuff' as const } : { type: 'buff' as const }),
          ...(title ? { title } : {}),
          ...(values.length ? { levelValues: values } : {}),
          ...(Array.isArray(ability.allowed_items) ? { allowedItems: ability.allowed_items.map(String) } : {}),
          ...(n(ability.probability) != null && n(ability.probability)! < 100 ? { probability: n(ability.probability)! } : {}),
        }]
        const primary = effects[0]
        return {
          code: primary?.code ?? code,
          value: primary?.value ?? n(ability.value) ?? 0,
          ...(n(ability.level) != null ? { level: n(ability.level)! } : {}),
          ...(Array.isArray(ability.allowed_items) ? { allowedItems: ability.allowed_items.map(String) } : {}),
          title: text(ability.name) || `Build ${index + 1}`,
          ...(values.length ? { levelValues: values } : {}),
          effects,
        }
      }),
    }))
}

/** Older imports store one effect directly on each choice; normalize it for display and calculations. */
export function builderEffects(option: BuilderOption): BuilderEffect[] {
  return option.effects?.length ? option.effects : [{
    code: option.code,
    value: option.value,
    ...(option.title ? { title: option.title } : {}),
    ...(option.levelValues?.length ? { levelValues: option.levelValues } : {}),
    ...(option.allowedItems?.length ? { allowedItems: option.allowedItems } : {}),
    ...(option.probability != null ? { probability: option.probability } : {}),
  }]
}

export function builderValueAtLevel(effect: BuilderEffect, level: number): number {
  const byLevel = new Map<number, number>()
  for (const point of effect.levelValues ?? []) {
    if (Number.isFinite(point.level) && Number.isFinite(point.value)) byLevel.set(point.level, point.value)
  }
  const values = [...byLevel].map(([pointLevel, value]) => ({ level: pointLevel, value })).sort((a, b) => a.level - b.level)
  // values are saved as RollerCoin shows them (signed: see shownValue)
  if (!values.length) return effect.value
  // RollerCoin's value goes up at each level step (basic, 10, 20 …) and holds until the next one
  return [...values].reverse().find(point => point.level <= level)?.value ?? values[0].value
}

export function builderEffectsAtLevel(s: Hamster, level: number, choices: Record<number, number> = {}): Record<string, number> {
  const result: Record<string, number> = {}
  for (const slot of s.builder) {
    const option = slot.options[choices[slot.slot]]
    if (!option) continue
    for (const effect of builderEffects(option)) {
      if (!effect.code) continue
      result[effect.code] = (result[effect.code] ?? 0) + builderValueAtLevel(effect, level)
    }
  }
  return result
}

/**
 * Oldest to newest: by the release day an admin set, else the time in RollerCoin's id (ids start with the
 * time the hamster was created); same day → id order. Hamsters with neither count as the newest.
 */
export function byRelease(a: Pick<Hamster, 'id' | 'name' | 'released' | 'order'>, b: Pick<Hamster, 'id' | 'name' | 'released' | 'order'>): number {
  // the order an admin set comes first; hamsters without one (new ones) follow, oldest first
  if (a.order != null && b.order != null && a.order !== b.order) return a.order - b.order
  if ((a.order == null) !== (b.order == null)) return a.order == null ? 1 : -1
  const ta = releaseTime(a), tb = releaseTime(b)
  if ((ta == null) !== (tb == null)) return ta == null ? 1 : -1
  if (ta != null && tb != null && ta !== tb) return ta - tb
  const rc = (id: string) => /^[0-9a-f]{24}$/i.test(id)
  return rc(a.id) && rc(b.id) ? a.id.toLowerCase().localeCompare(b.id.toLowerCase()) : a.name.localeCompare(b.name)
}
/** when a hamster came out: the admin's date if set, else the time in its RollerCoin id; null when unknown */
export function releaseTime(s: Pick<Hamster, 'id' | 'released'>): number | null {
  if (s.released) {
    const t = Date.parse(`${s.released}T00:00:00Z`)
    if (!Number.isNaN(t)) return t
  }
  return /^[0-9a-f]{24}$/i.test(s.id) ? parseInt(s.id.slice(0, 8), 16) * 1000 : null
}

export const autoGen = (s: Pick<Hamster, 'ultimates' | 'builder'>): 1 | 2 | 3 => (s.builder.length ? 3 : s.ultimates.length ? 2 : 1)

/** What one paste (any mix of the four responses) contains. */
export interface HamsterPaste {
  hamsters: (Partial<Hamster> & { baseFromSale?: boolean })[]   // with id or slug; baseFromSale: RollerCoin's own starting stats
  sets: PetSet[]
  expeditions: Expedition[]
  mine: (MyHamster & { slug: string | null })[]
}

export function parseHamsterPaste(textIn: string): HamsterPaste {
  const out: HamsterPaste = { hamsters: [], sets: [], expeditions: [], mine: [] }
  const chunks = jsonChunks(textIn).map(c => (isObj(c) && 'data' in c ? c.data : c))
  if (!chunks.length) throw new Error('No JSON found. Paste the Response body (it starts with { ).')

  for (const c of chunks) {
    // expeditions/list
    if (Array.isArray(c) && c.some(o => isObj(o) && 'duration_seconds' in o)) {
      for (const [i, e] of c.filter(isObj).entries()) out.expeditions.push({
        sort: n(e.sort) ?? i + 1,
        id: String(e.id ?? e._id), name: text(e.title) || 'Expedition', seconds: n(e.duration_seconds) ?? 0,
        difficulty: n(e.display_parameters?.difficulty?.amount) ?? 5, lootChance: n(e.display_parameters?.loot_chance?.amount) ?? 0,
        lootValue: n(e.display_parameters?.loot_value?.amount) ?? 0, image: e.media?.preview_images?.preview_url ?? null, tag: e.tag?.text || null,
      })
      continue
    }
    if (!isObj(c)) continue
    // pets/sets
    if (Array.isArray(c.sets)) {
      for (const s of c.sets.filter(isObj)) {
        const members = (Array.isArray(s.pets) ? s.pets : []).filter(isObj)
        out.sets.push({
          id: String(s._id), name: text(s.title) || 'Set', image: abs(s.media?.preview_url),
          levels: (Array.isArray(s.levels) ? s.levels : []).filter(isObj).filter((l: Obj) => (n(l.level) ?? 0) > 0).map((l: Obj) => ({
            level: n(l.level) ?? 0, need: n(l.condition_to_receive?.amount) ?? 0,
            bonuses: (Array.isArray(l.extra_characteristics) ? l.extra_characteristics : []).map((x: Obj) => ({ type: String(x.type), value: n(x.value) ?? 0 })),
            rewards: (Array.isArray(l.rewards) ? l.rewards : []).filter(isObj).map((r: Obj) => {
              const currency = r.item?.currency ? String(r.item.currency) : undefined
              const raw = n(r.item?.amount) ?? 0
              // RLT, RST and HMT come in millionths (25000000 = 25 RLT)
              const amount = r.type === 'money' && /^(RLT|RST|HMT)$/i.test(currency ?? '') ? raw / 1e6 : raw
              return { type: String(r.type ?? 'item'), amount, ...(currency ? { currency } : {}), ...(r.item?.item_id ? { itemId: String(r.item.item_id) } : {}) }
            }).filter((r: SetReward) => r.amount > 0),
          })),
          members: members.map((p: Obj) => String(p._id)),
        })
        for (const p of members) out.hamsters.push({ id: String(p._id), slug: slugOf(p.idle_url), name: text(p.title), image: p.idle_url ?? null, setId: String(s._id) })
      }
      continue
    }
    // gym/hamsters-list (has stats)
    if (Array.isArray(c.pets) && c.pets.some((p: Obj) => isObj(p) && p.characteristics)) {
      for (const p of c.pets.filter(isObj)) {
        const level = n(p.level) ?? 1
        const { extras, loot } = extrasOf(p)
        const slug = slugOf(p.media?.preview?.idle_url)
        const idle = (Array.isArray(p.skins) ? p.skins : []).find((s: Obj) => n(s.unlock_level) === 1)?.media?.preview?.idle_url ?? p.media?.preview?.idle_url ?? null
        const skins = (Array.isArray(p.skins) ? p.skins : []).filter(isObj).map((sk: Obj) => ({ level: n(sk.unlock_level) ?? 1, image: sk.media?.preview?.idle_url })).filter((sk: any) => sk.image)
        out.hamsters.push({
          id: String(p.pets_id), slug, name: text(p.title), image: idle, extras, lootItems: loot, background: abs(p.media?.background_url), skins,
          ultimates: ultimatesOf(p), builder: builderOf(p), detailed: true,
        })
        out.mine.push({ uid: String(p.users_pets_id), hamsterId: String(p.pets_id), slug, name: (p.name || text(p.title)).trim() || text(p.title), level, setBonuses: null })
      }
      continue
    }
    // a store offer (the daily hamster sale, landing_sale events), or a season pass reward (the season pass rewards
    // list: items of type "pet" with the hamster in "product"): the hamster type with its starting stats
    const offerItems = [c.item, ...(Array.isArray(c.items) ? c.items : []), ...(Array.isArray(c.offers) ? c.offers : [])]
      .filter(isObj).flatMap((offer: Obj) => (Array.isArray(offer.items) ? offer.items : [])).filter((x: Obj) => isObj(x) && x.item_type === 'pet' && isObj(x.data))
    const passPets = (Array.isArray(c.items) ? c.items : [])
      .filter((x: Obj) => isObj(x) && x.type === 'pet' && isObj(x.product) && (x.product._id || x.product.pets_id))
      .map((x: Obj) => ({ data: x.product }))
    if (offerItems.length || passPets.length) {
      for (const { data: p } of [...offerItems, ...passPets] as Obj[]) {
        const { extras, loot } = extrasOf(p)
        const idle = p.media?.idle_url ?? p.media?.preview?.idle_url ?? null
        const ch = isObj(p.characteristics) ? p.characteristics : null
        const stat = (k: string) => n(ch?.[k]?.default ?? ch?.[k]?.value ?? ch?.[k])
        const base = ch && STATS.every(k => stat(k) != null) ? (Object.fromEntries(STATS.map(k => [k, stat(k)!])) as Stats) : null
        out.hamsters.push({
          id: String(p._id ?? p.pets_id), slug: slugOf(idle), name: text(p.title), image: idle,
          extras, lootItems: loot, ultimates: ultimatesOf(p), builder: builderOf(p), detailed: true,
          // a store (or season pass) hamster comes at its starting level, so these are its base stats
          ...(base ? { base, baseLevel: n(p.level) ?? 1, baseFromSale: true } : {}),
        })
      }
      continue
    }
    // pets/user-pets (no stats, no pets_id: matched by picture folder)
    if (Array.isArray(c.items) && c.items.some((p: Obj) => isObj(p) && 'users_pets_id' in p)) {
      for (const p of c.items.filter(isObj)) {
        const slug = slugOf(p.media?.preview?.idle_url)
        const { extras, loot } = extrasOf(p)
        out.hamsters.push({ slug, extras, lootItems: loot, ultimates: ultimatesOf(p), builder: builderOf(p), detailed: true, background: abs(p.media?.background_url) })
        out.mine.push({
          uid: String(p.users_pets_id), hamsterId: slug ? `slug:${slug}` : '', slug, name: String(p.name ?? ''), level: n(p.level) ?? 1,
          setBonuses: Array.isArray(p.set?.sets_modificators) ? p.set.sets_modificators.map((x: Obj) => ({ type: String(x.type), value: n(x.value) ?? 0 })) : null,
        })
      }
    }
  }
  if (!out.hamsters.length && !out.sets.length && !out.expeditions.length)
    throw new Error('Found JSON, but no hamsters, sets or expeditions in it.')
  return out
}

/**
 * A paste's Ability Builder over the saved one: RollerCoin sends each ability's level 1 value only, so a saved slot
 * with the same abilities keeps its order, slot type, names and level tables; its values follow RollerCoin's level 1
 * value (a level table typed in another unit is scaled to match). A slot whose abilities changed is RollerCoin's.
 */
export function mergeBuilder(saved: BuilderSlot[], pasted: BuilderSlot[]): BuilderSlot[] {
  const sig = (o: BuilderOption) => builderEffects(o).map(e => e.code).sort().join('+')
  return pasted.map(slot => {
    const old = saved.find(s => s.slot === slot.slot)
    if (!old) return slot
    const sameAbilities = old.options.map(sig).sort().join('|') === slot.options.map(sig).sort().join('|')
    if (!sameAbilities) return { ...slot, ...(old.title ? { title: old.title } : {}) }
    // options with the same abilities (Lucky Haul twice) pair up by the closest value
    const left = [...slot.options]
    const size = (o: BuilderOption) => Math.abs(builderEffects(o)[0]?.value ?? o.value)
    const options = old.options.map(o => {
      const same = left.filter(p => sig(p) === sig(o))
      const fresh = same.reduce((best, p) => (Math.abs(size(p) - size(o)) < Math.abs(size(best) - size(o)) ? p : best), same[0])
      left.splice(left.indexOf(fresh), 1)
      const freshEffects = builderEffects(fresh)
      const effects = builderEffects(o).map(e => {
        const rc = freshEffects.find(f => f.code === e.code)
        if (!rc) return e
        // sizes compared (a saved value is signed the way the site shows it, a pasted one as RollerCoin sends it)
        const lv1 = Math.abs(e.levelValues?.find(v => v.level === 1)?.value ?? e.value)
        const scale = lv1 && rc.value && lv1 !== Math.abs(rc.value) ? Math.abs(rc.value) / lv1 : 1
        if (scale === 1) return e
        return {
          ...e, value: +(e.value * scale).toFixed(4),
          ...(e.levelValues ? { levelValues: e.levelValues.map(v => ({ ...v, value: +(v.value * scale).toFixed(4) })) } : {}),
        }
      })
      return { ...o, code: effects[0]?.code ?? o.code, value: effects[0]?.value ?? o.value, effects }
    })
    return { ...old, options }
  })
}

/**
 * A hamster added by hand ("slug:<name>") and the same hamster from RollerCoin (its real id, same picture folder)
 * become one: RollerCoin's entry keeps its id, codes and stats, and takes the typed-in ability details and anything
 * it lacks. Returns the hamsters and the ids that went away.
 */
export function foldDuplicates(hamsters: Record<string, Hamster>): { hamsters: Record<string, Hamster>; removed: string[] } {
  const next = { ...hamsters }
  const removed: string[] = []
  for (const h of Object.values(hamsters)) {
    if (!h.id.startsWith('slug:') || !h.slug) continue
    const real = Object.values(next).find(r => r.slug === h.slug && !r.id.startsWith('slug:'))
    if (!real) continue
    const filled = Object.fromEntries(Object.entries(h).filter(([k, v]) => v != null && (real as unknown as Record<string, unknown>)[k] == null))
    next[real.id] = {
      ...filled, ...real,
      builder: real.builder.length ? mergeBuilder(h.builder, real.builder) : h.builder,
      skins: real.skins?.length ? real.skins : h.skins,
      genManual: real.genManual || h.genManual, gen: real.genManual ? real.gen : h.genManual ? h.gen : real.gen,
    }
    delete next[h.id]
    removed.push(h.id)
  }
  return { hamsters: next, removed }
}

/** Merge a paste into the shared database (manual edits are kept). */
export function mergeIntoDb(db: HamsterDb, p: HamsterPaste): HamsterDb {
  const hamsters = { ...db.hamsters }
  const bySlug = () => new Map(Object.values(hamsters).filter(s => s.slug).map(s => [s.slug!, s.id]))
  for (const part of p.hamsters) {
    let id = part.id ?? null
    if (!id && part.slug) id = bySlug().get(part.slug) ?? `slug:${part.slug}`
    if (!id) continue
    // a real id replaces a "slug:" placeholder
    if (part.slug && !id.startsWith('slug:') && hamsters[`slug:${part.slug}`]) {
      hamsters[id] = { ...hamsters[`slug:${part.slug}`], id }
      delete hamsters[`slug:${part.slug}`]
    }
    const cur: Hamster = hamsters[id] ?? {
      id, slug: part.slug ?? null, name: part.name || part.slug || 'Hamster', image: part.image ?? null, setId: null,
      gen: null, base: null, baseLevel: 1, extras: {}, lootItems: [], ultimates: [], builder: [], background: null, skins: [],
    }
    const next: Hamster = {
      ...cur,
      // RollerCoin only sends level 1 values: typed-in level tables and slot types are kept
      builder: part.builder?.length ? mergeBuilder(cur.builder, part.builder) : cur.builder,
      slug: cur.slug ?? part.slug ?? null,
      name: part.name || cur.name,
      image: cur.image ?? part.image ?? null,
      setId: part.setId ?? cur.setId,
      extras: part.extras && Object.keys(part.extras).length ? part.extras : cur.extras,
      lootItems: part.lootItems?.length ? part.lootItems : cur.lootItems,
      ultimates: part.ultimates?.length ? part.ultimates : cur.ultimates,
      detailed: cur.detailed || part.detailed,
      background: part.background ?? cur.background ?? null,
      skins: part.skins?.length ? part.skins : cur.skins ?? [],
      // a store offer's stats are RollerCoin's own starting stats: they replace what's saved, typed-in values too
      ...(part.base && (!cur.baseManual || part.baseFromSale)
        ? { base: part.base, baseLevel: part.baseLevel ?? cur.baseLevel, ...(part.baseFromSale ? { baseManual: false } : {}) }
        : {}),
    }
    if (!next.genManual) next.gen = next.detailed ? autoGen(next) : null
    hamsters[id] = next
  }
  // set membership from the sets list
  const sets = p.sets.length ? p.sets : db.sets
  for (const s of sets) for (const m of s.members) if (hamsters[m]) hamsters[m] = { ...hamsters[m], setId: s.id }
  // RollerCoin's numbers turned into the shown ones (signed), so admin shows and saves them as the site uses them
  return {
    hamsters: Object.fromEntries(Object.entries(hamsters).map(([id, h]) => [id, shownHamster(h)])),
    sets: sets.map(shownSet),
    expeditions: (p.expeditions.length ? p.expeditions : db.expeditions).slice().sort(byRcOrder),
    updatedAt: new Date().toISOString(),
  }
}

/** Stats sum at a level. Real pasted stats win; otherwise the hamster's base (+1 per level). */
export function statsSum(sp: Hamster | undefined, h: Pick<MyHamster, 'level'>): number | null {
  if (!sp?.base) return null
  return Math.min(STAT_MAX * 3, sum(sp.base) + Math.max(0, h.level - sp.baseLevel))
}

/**
 * The survival update (higher chances past 250 total stats, up to 92% at 450). RollerCoin announced it
 * as upcoming; set to false for the old rules (90% cap at 300) until it's live in the game.
 */
export const NEW_SURVIVAL = true

const oldCurve = (statSum: number) => (statSum <= 30 ? 20 : 20 + 70 * ((statSum - 30) / 270) ** 2)
/** Basic survival chance from the stats sum (RollerCoin blog tables, see top of file). */
export const basicChance = (statSum: number) => {
  if (!NEW_SURVIVAL) return statSum >= 300 ? 90 : oldCurve(statSum)
  if (statSum <= 250) return oldCurve(statSum)
  const at250 = oldCurve(250)                                                         // 66.47%
  if (statSum <= 300) return at250 + (85 - at250) * (statSum - 250) / 50              // → 85% at 300
  return Math.min(92, 85 + 7 * (statSum - 300) / 150)                                 // → 92% at 450
}
/** difficulty 1 → +5%, 10 → −5% */
export const difficultyInfluence = (d: number) => 5 - (Math.min(10, Math.max(1, d)) - 1) * (10 / 9)

export interface SurviveParts { basic: number; difficulty: number; ability: number; set: number; total: number; sure: boolean }
export function surviveChance(statSum: number, difficulty: number, extras: Record<string, number>, setBonus: number, ult?: Ultimate | null): SurviveParts {
  const sure = ult?.code === 'sure_win'
  const boosted = ult && /boost/i.test(ult.code) ? Math.max(statSum, STAT_MAX * 3) : statSum   // Boost Mode: every stat at its max (150)
  const basic = basicChance(boosted)
  // Local Expert: any difficulty above 5 counts as 5 (keeps the bonus of easy maps, no penalty on hard ones)
  const diff = difficultyInfluence(extras.local_expert ? Math.min(difficulty, 5) : difficulty)
  const ability = (extras.survive_percent ?? 0) + (extras.negative_survive_percent ?? 0)   // signed, as shown
  const total = sure ? 100 : Math.max(0, Math.min(100, basic + diff + ability + setBonus))
  return { basic, difficulty: diff, ability, set: setBonus, total, sure }
}

/** Trip time in seconds (RollerCoin's own formula from its expeditions page). */
export function tripSeconds(seconds: number, extras: Record<string, number>, setSpeed: number, ult?: Ultimate | null) {
  // the Expedition Time %, as shown: −30 makes it 30% shorter, +30 longer (at most 80% shorter)
  const change = Math.max((extras.speed_percent ?? 0) + (extras.negative_speed_percent ?? 0) + setSpeed, -80)
  const mult = ult?.code === 'high_risk_high_reward' && ult.targetCount ? ult.targetCount : 1
  // Fast Track (an ultimate): the next expedition shorter by its tier's % (−50, −75, −90)
  const fast = ult?.code === 'fast_track' && ult.effect ? 1 - Math.min(Math.abs(ult.effect), 100) / 100 : 1
  return Math.max(0, seconds * mult * fast * (1 + change / 100))
}

/**
 * A set's bonuses with `have` of its hamsters. The levels add up, like RollerCoin's: every level reached gives its
 * own bonus (Community Set: 2/3 gives −10% Relax time, 3/3 another −15%, so −25% in all), not just the highest one.
 */
export function setBonusesAt(set: PetSet, have: number): { type: string; value: number }[] {
  const out = new Map<string, number>()
  for (const l of set.levels) if (have >= l.need) for (const b of l.bonuses) out.set(b.type, (out.get(b.type) ?? 0) + b.value)
  return [...out].map(([type, value]) => ({ type, value }))
}
/** one kind of a set's bonus with `have` of its hamsters (all levels reached, added up) */
export const setBonusOf = (set: PetSet, have: number, type: string) => setBonusesAt(set, have).filter(b => b.type === type).reduce((a, b) => a + b.value, 0)

/** Set level a player has for a set (unique member hamsters owned) and its bonuses (every level reached, added up). */
export function setStatus(set: PetSet, ownedHamsters: Set<string>) {
  const have = set.members.filter(m => ownedHamsters.has(m)).length
  const lvl = [...set.levels].filter(l => have >= l.need).sort((a, b) => b.level - a.level)[0] ?? null
  return { have, level: lvl?.level ?? 0, bonuses: setBonusesAt(set, have) }
}

/** what Local Expert does (RollerCoin's blog) */
export const LOCAL_EXPERT_DOES = 'Difficulty above 5 counts as 5 (no survive penalty on hard maps)'
/** Readable names for bonus codes */
export const BONUS_LABEL: Record<string, string> = {
  survive_percent: 'Survive Chance', negative_survive_percent: 'Survive Chance', speed_percent: 'Expedition Time', negative_speed_percent: 'Expedition Time',
  loot_percent: 'Extra Loot', negative_loot_percent: 'Extra Loot', xp_percent: 'Extra XP', negative_xp_percent: 'Extra XP',
  cooldown_percent: 'Relax Time', negative_cooldown_percent: 'Relax Time', games_boost_percent: 'Games Boost', negative_games_boost_percent: 'Games Boost',
  buyback_discount: 'Buyback Discount', negative_buyback_discount: 'Buyback Discount', base_xp_share_percent: 'Influencer', rapid_lvl_up: 'Rapid Level Up',
  overtime_duty_percent: 'Overtime Duty', remote_bonus: 'Remote Bonus', remote_power: 'Remote Power', rlt_chest: 'RLT Chest',
  season_xp_chest: 'Season XP Chest', keep_it_going: 'Keep It Going', rest_speed_up_chest: 'Skip Rest Chest', rest_relay: 'Rest Relay', set_influencer: 'Set Influencer',
  lucky_haul: 'Lucky Haul', lucky_charge: 'Lucky Charge', charge_relay: 'Charge Relay', rlt_walk: 'RLT Walk', speed_up_walk: 'Speed Up Walk', local_expert: 'Local Expert',
}
/**
 * Abilities that give an amount per hour (RollerCoin's "5 mins/hour", "0.15 RLT/h", "0.5 Speed Up/h"):
 * the relays are saved in seconds (300 = 5 min), the walks as the amount itself
 */
export const PER_HOUR: Record<string, (v: number) => string> = {
  rest_relay: v => `${+(v / 60).toFixed(1)} min/h`,
  charge_relay: v => `${+(v / 60).toFixed(1)} min/h`,
  rlt_walk: v => `${+v.toFixed(4)} RLT/h`,
  // Speed Up Walk (BB Smoke, RollerCoin's blog): saved as RollerCoin sends it, items per 2 full hours of a won
  // expedition (per 4 hours alive in a lost one); shown per hour like the blog and the other walks
  speed_up_walk: v => `${speedUpPerHour(v)} Speed Up/h`,
}
/** Lucky Haul: its value is the extra loot in % (400 = loot ×5), with a % chance */
export const luckyMultiplier = (value: number) => +(1 + Math.abs(value) / 100).toFixed(2)
/** what it adds on average: 10% chance of ×5 = +40% loot */
export const luckyAverage = (value: number, probability = 100) => +(Math.abs(value) * probability / 100).toFixed(2)
/**
 * Every bonus is saved as RollerCoin shows it: "Expedition Time −30%" is −30, "Survive Chance −8%" (a debuff) is −8,
 * "Relax Time +20%" (a debuff that rests longer) is +20, Lady Minerra's "Survive Chance −5%" is −5. RollerCoin's own
 * data isn't always like that: a time, rest or buyback bonus that shortens or lowers comes with or without a minus
 * (Lord Hexron's −50 and Valkirita's 50 are both "Expedition Time −50%" on its blog, Goodncle's −50 and Badncle's 50
 * both "Buyback Discount −50%"), and Ability Builder debuffs come as a negative_ code with a plain number. shownValue
 * turns any of those into the shown number; it changes nothing that's already right, so it can run on any data.
 * Only % bonuses are touched (chests, per-hour rewards, multipliers and on/off abilities keep their numbers).
 */
const LOWERS = new Set(['speed_percent', 'cooldown_percent', 'buyback_discount'])
const isPercentBonus = (base: string) => /(_percent|_discount)$/.test(base)
export function shownValue(code: string, value: number, type?: 'buff' | 'debuff'): number {
  const base = code.replace(/^negative_/, '')
  if (!isPercentBonus(base) || !Number.isFinite(value)) return value
  const debuff = type ? type === 'debuff' : code.startsWith('negative_')
  const size = Math.abs(value)
  if (LOWERS.has(base)) return debuff ? size : -size       // shorter / cheaper is the buff
  return debuff ? -size : value                             // a plain one keeps its sign (Lady Minerra's −5)
}
/** is this shown value a good thing (a buff)? Shorter time, rest or buyback is; for the rest, more is */
export const isGoodBonus = (code: string, value: number) => (LOWERS.has(code.replace(/^negative_/, '')) ? value < 0 : value > 0)
/** a hamster's bonuses as shown (see shownValue): its always-on extras and every Ability Builder effect */
export function shownHamster(h: Hamster): Hamster {
  const extras = Object.fromEntries(Object.entries(h.extras).map(([code, v]) => [code, shownValue(code, v)]))
  const effect = (e: BuilderEffect): BuilderEffect => ({
    ...e,
    value: shownValue(e.code, e.value, e.type),
    ...(e.levelValues ? { levelValues: e.levelValues.map(p => ({ ...p, value: shownValue(e.code, p.value, e.type) })) } : {}),
  })
  const builder = h.builder.map(slot => ({
    ...slot,
    options: slot.options.map(o => ({
      ...o,
      ...(o.code ? { value: shownValue(o.code, o.value) } : {}),
      ...(o.levelValues ? { levelValues: o.levelValues.map(p => ({ ...p, value: shownValue(o.code, p.value) })) } : {}),
      ...(o.effects ? { effects: o.effects.map(effect) } : {}),
    })),
  }))
  return { ...h, extras, builder }
}
/** a set's bonuses as shown (Community Set: "Relax Time −10%" is −10) */
export function shownSet(set: PetSet): PetSet {
  return { ...set, levels: set.levels.map(l => ({ ...l, bonuses: l.bonuses.map(b => ({ ...b, value: shownValue(b.type, b.value) })) })) }
}
/** how a bonus reads: "+10%", "−25%" (time/relax bonuses shorten), flat ones without % */
export function bonusText(code: string, value: number, probability?: number): string {
  const base = code.replace(/^negative_/, '')
  if (base === 'lucky_haul') return `Lucky Haul ${probability ?? 100}% Chance: Loot ×${luckyMultiplier(value)}`
  if (base === 'speed_up_walk') return `Speed Up Walk: ${speedUpWalkDoes(value)}`
  if (PER_HOUR[base]) return `${BONUS_LABEL[base] ?? base} ${PER_HOUR[base](Math.abs(value))}`
  if (base === 'local_expert') return `Local Expert: ${LOCAL_EXPERT_DOES}`
  if (base === 'lucky_charge') return `Lucky Charge: ${luckyChargeDoes(value)}`
  // Keep It Going (Lady Minerra, RollerCoin's blog): an on/off ability, its value doesn't matter
  if (base === 'keep_it_going') return `Keep It Going: ${KEEP_IT_GOING_DOES}`
  // a single chest needs no number: "RLT Chest" (two or more: "RLT Chest +2")
  if (/_chest$/.test(base) && Math.abs(value) === 1) return BONUS_LABEL[base] ?? base.replace(/_/g, ' ')
  const flat = ['rlt_chest', 'season_xp_chest', 'rest_relay', 'remote_power', 'keep_it_going', 'rest_speed_up_chest'].includes(base)
  // the value is saved as shown, sign and all
  return `${BONUS_LABEL[code] ?? base.replace(/_/g, ' ').replace(/\b([a-z])/g, c => c.toUpperCase())} ${value < 0 ? '−' : '+'}${+Math.abs(value).toFixed(2)}${flat ? '' : '%'}`
}
/**
 * Lucky Charge (Krampus, RollerCoin's blog): after an expedition (won or lost), a chance to fully charge the ultimate,
 * Overcharged ones up to Tier III. Saved as its chance in % (15); an older paste saved only 1, without the chance.
 */
export const luckyChargeDoes = (value: number) => value > 1
  ? `${+value.toFixed(2)}% chance to fully charge the Ultimate after an expedition`
  : 'chance to fully charge the Ultimate after an expedition'
/**
 * Speed Up Walk (BB Smoke, RollerCoin's blog): Speed Up items for every 2 full hours of a successful expedition, and for
 * every 4 full hours the hamster stayed alive in a failed one (from the original duration, rounded down; a 24 h trip = 12)
 */
/** Speed Up Walk per hour: RollerCoin's number is per 2 hours (1 = 0.5/h) */
export const speedUpPerHour = (value: number, hours = 2) => +(Math.abs(value) / hours).toFixed(3)
export const speedUpWalkDoes = (value: number) => {
  const n = +Math.abs(value).toFixed(3)
  return `${n} Speed Up item${n === 1 ? '' : 's'} for every 2 full hours of a successful expedition (every 4 hours alive if it fails)`
}
export const KEEP_IT_GOING_DOES = 'no rest after a successful expedition, but triple the rest after a failed one'
export const ULT_LABEL: Record<string, string> = {
  fast_track: 'Fast Track', pirate_luck: 'Pirate Luck', smart_study: 'Smart Study', loot_conversion: 'Loot Conversion',
  sure_win: 'Sure Win (guaranteed survival)', chests_multiplier: 'Chests Multiplier', ultimate_remote_power: 'Remote Power',
  high_risk_high_reward: 'High Risk High Reward', boost_mode: 'Boost Mode (all stats 150)',
  ultimate_rest_skipper: 'Rest Skipper', ultimate_rest_relay: 'Rest Relay',
}
/** RollerCoin names some ultimates after the passive they match (`ultimate_rest_relay` works like `rest_relay`) */
export const ultBase = (code: string) => (code === 'ultimate_rest_relay' ? 'rest_relay' : code)

/** the hamster's scene picture (RollerCoin keeps one per hamster folder) */
export const backgroundOf = (s: Hamster) => s.background ?? (s.slug ? `https://static.rollercoin.com/static/img/pets/${s.slug}/background.png` : null)

/** base stats sum when manually provided in the shared catalog */
export function baseSum(s: Hamster): number | null {
  if (s.base) return s.base.health + s.base.strength + s.base.luck
  return null
}

/** fixed survive bonus plus the selected builder effect in each slot */
/**
 * Passive abilities that are always on. For an Ability Builder hamster, a paste of someone's own hamster also
 * lists the effects of the builds they picked; those come from the chosen build instead, so they're left out here.
 */
export function fixedExtras(s: Hamster): Record<string, number> {
  if (!s.builder.length) return s.extras
  const fromBuilds = new Set(s.builder.flatMap(slot => slot.options.flatMap(option => builderEffects(option).map(effect => effect.code))))
  return Object.fromEntries(Object.entries(s.extras).filter(([code]) => !fromBuilds.has(code)))
}

export function surviveMods(s: Hamster, level = s.baseLevel, choices: Record<number, number> = {}): { fixed: number; localExpert: boolean } {
  const selected = builderEffectsAtLevel(s, level, choices)
  const extras = fixedExtras(s)
  // signed, as shown: a debuff's value already has its minus
  const fixed = (extras.survive_percent ?? 0) + (selected.survive_percent ?? 0)
    + (extras.negative_survive_percent ?? 0) + (selected.negative_survive_percent ?? 0)
  return { fixed, localExpert: !!(extras.local_expert || selected.local_expert) }
}
/** expedition time % that's always on (builder hamsters' time comes from their chosen build) */
export const speedOf = (s: Hamster, level = s.baseLevel, choices: Record<number, number> = {}) => {
  const selected = builderEffectsAtLevel(s, level, choices)
  const extras = fixedExtras(s)
  // the Expedition Time % as shown (−30: shorter, +30: longer), every source added up
  return (extras.speed_percent ?? 0) + (selected.speed_percent ?? 0) + (extras.negative_speed_percent ?? 0) + (selected.negative_speed_percent ?? 0)
}

/** the Relax Time % as shown (−45: shorter rest, +20: longer), always-on and the chosen builds' added up */
export const relaxOf = (s: Hamster, level = s.baseLevel, choices: Record<number, number> = {}) => {
  const selected = builderEffectsAtLevel(s, level, choices)
  const extras = fixedExtras(s)
  return (extras.cooldown_percent ?? 0) + (selected.cooldown_percent ?? 0) + (extras.negative_cooldown_percent ?? 0) + (selected.negative_cooldown_percent ?? 0)
}
/** after an expedition a hamster rests: 24 h after a win, 48 h after a loss, changed by its Relax Time % (as shown:
 *  −25 rests 25% less, +20 rests 20% more) */
export const RELAX_WIN_SECONDS = 24 * 3600
export const RELAX_LOSS_SECONDS = 48 * 3600
export function relaxSeconds(base: number, relaxChange: number) {
  return Math.max(0, base * (1 + Math.max(relaxChange, -100) / 100))
}

/** the ultimate worth toggling for survival: Boost Mode (stats to 150 each). Sure Win is left out: it's simply 100%. */
export const survivalUltimate = (s: Hamster) => s.ultimates.find(u => /boost/i.test(u.code)) ?? null
/** ultimates that change what the maps show (survive chance or expedition time), so a tier of them can be picked */
export const changesMaps = (code: string) => /boost/i.test(code) || code === 'sure_win' || code === 'fast_track' || code === 'high_risk_high_reward'
/** the ultimate a hamster's picks use on the maps: a picked tier, else (an older pick) Boost Mode on */
export const pickedUltimate = (s: Hamster, t: { ult?: boolean; ultIndex?: number } | undefined) =>
  (t?.ultIndex != null && s.ultimates[t.ultIndex] && changesMaps(s.ultimates[t.ultIndex].code) ? s.ultimates[t.ultIndex] : null)
  ?? (t?.ult ? survivalUltimate(s) : null)
