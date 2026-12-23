import { jsonChunks } from './rcRacks'

import { formatHashrate } from './utils'
import { PART_IDS, PART_LABELS, RARITY_LABELS, RARITIES } from '../constants'

/**
 * Progression event data from RollerCoin's login-only responses, pasted as text
 * (several at once is fine; only Response bodies, never request headers):
 *
 *   progression-event?…            data is a base64 string of
 *                                  { event: { _id, title, end_date, max_level, max_xp, max_multiplier },
 *                                    rewards: [{ required_level, type, amount, item_id, item }],
 *                                    levels_config: [{ level, level_xp, required_xp }] }   (required_xp = running total)
 *   progression-tasks?…            [{ id, type, title, xp_reward, amount, additional_data }]
 *                                  xp_reward = XP per action (e.g. per 1 RLT spent);
 *                                  amount    = small units per 1 XP (1e6 / 500 = 2000 XP per RLT)
 *   progression-multiplier-tasks?… [{ id, type, title, multiplier, amount, ttl_time }]
 *                                  multiplier ×100: 100 = +x1 for each `amount` RLT exchanged, lasting ttl_time ms
 *   progression-user-stats?…       the player's own XP / level / multiplier (personal paste)
 */

export interface EventReward {
  type: string
  label: string
  amount: number
  itemId: string | null
  /** picture from the response (miner gif, rack, loot box art); coins/battery/XP use the icons in assets/rewards */
  image?: string | null
  miner?: { name: string; power: number; bonus: number; level: number; filename: string | null }
  rack?: { name: string; cells: number | null }
  box?: { title: string; items: string[]; contents?: { name: string; amount: number }[] }
}
export interface EventLevel { level: number; xp: number; levelXp: number; rewards: EventReward[] }
export interface EventTask {
  id: string; type: string; title: string; description: string; xp: number; places: string[]; excluded: string[]
  /** puzzle tasks give a spin instead of XP: what the task gives, e.g. "1 spin (tier 2)" */
  reward?: string
  /** puzzle tasks: how many to do, in real units (9 for "Exchange 9 RLT"), and the spin's tier */
  count?: number
  tier?: number
}
export interface MultiplierTask { id: string; type: string; title: string; perUnit: number; amount: number; ttlHours: number | null }
export interface UserStats {
  xp: number | null; level: number | null; multiplier: number | null
  /** puzzle: your progress per task (personal, never saved in the shared copy) */
  tasks?: Record<string, { progress: number; claimed: boolean }>
}

/** puzzle board: the random rewards a spin can give (tiles in RollerCoin's order; cells = 1 or 2 columns wide) */
export interface BoardTile {
  id: string
  sort: number
  cells: number
  type: string            // miner | money | utility_item | …
  label: string           // "Shock Therapy", "200 RST", "Repair Kit x1"
  image: string | null    // picture URL
  miner?: { power: number; bonus: number; level: number; filename: string }
}

export interface ProgressionData {
  id: string | null
  name: string | null
  start: string | null
  end: string | null
  maxLevel: number | null
  maxMultiplier: number | null
  levels: EventLevel[]
  tasks: EventTask[]
  multipliers: MultiplierTask[]
  /** puzzle events: the board of random rewards */
  board?: BoardTile[]
  /** points come multiplied by this (the burning event's levels: 1,000,000) */
  divider?: number | null
}

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || Object.values(v).find(x => typeof x === 'string' && x) || '') : '')
const clean = (s: string) => s.replace(/\{br\}/g, ' · ').replace(/\s+/g, ' ').trim()

/** RollerCoin sometimes sends `data` as base64-encoded JSON */
function unwrap(c: unknown): unknown {
  const d = isObj(c) && 'data' in c ? c.data : c
  if (typeof d === 'string' && /^[A-Za-z0-9+/=\s]{40,}$/.test(d)) {
    try {
      const bin = atob(d.replace(/\s+/g, ''))
      const bytes = Uint8Array.from(bin, ch => ch.charCodeAt(0))
      return JSON.parse(new TextDecoder().decode(bytes))
    } catch { /* not base64 JSON */ }
  }
  return d
}

function reward(r: Obj): EventReward {
  const it: Obj = isObj(r.item) ? r.item : {}
  const amount = n(r.amount) ?? 1
  const base = { type: String(r.type ?? ''), amount, itemId: r.item_id ?? it._id ?? null }
  switch (r.type) {
    case 'miner': {
      const name = text(it.name) || 'Miner'
      return { ...base, label: name, image: it.filename ? `https://static.rollercoin.com/static/img/market/miners/${it.filename}.gif` : null, miner: { name, power: n(it.power) ?? 0, bonus: (n(it.bonus) ?? 0) / 100, level: n(it.level) ?? 0, filename: it.filename ?? null } }
    }
    case 'rack': {
      const name = text(it.name) || 'Rack'
      const id = it._id ?? r.item_id
      return { ...base, label: name, image: id ? `https://static.rollercoin.com/static/img/market/racks/${id}.png` : null, rack: { name, cells: n(it.capacity) } }
    }
    case 'mystery_box': {
      const title = text(it.title) || text(r.title) || 'Loot box'
      const list = (Array.isArray(it.items) ? it.items : []).filter(isObj)
      const contents = list.map((x: Obj) => ({ name: text(x.item_info?.name) || String(x.type ?? ''), amount: n(x.amount) ?? 1 }))
      const items = contents.map(c => (c.amount > 1 ? `${c.amount.toLocaleString()} ${c.name}` : c.name))
      const media: string | undefined = it.media?.box_image_url || it.media?.box_url || it.media?.cover_url
      return { ...base, label: title, image: media ? `https://static.rollercoin.com/${media.replace(/^\//, '')}` : null, box: { title, items, contents } }
    }
    case 'season_pass_xp': return { ...base, label: `${amount.toLocaleString()} Season Pass XP` }
    case 'power': {
      // temporary power in Gh/s, for ttl_time ms
      const days = n(r.ttl_time) ? Math.round(n(r.ttl_time)! / 86400000 * 10) / 10 : null
      return { ...base, label: `${formatHashrate(amount)}${days ? ` for ${days} day${days === 1 ? '' : 's'}` : ''}` }
    }
    case 'money': {
      // coins in small units (1 RST = 1,000,000)
      const cur = String(r.currency || 'RLT')
      return { ...base, label: `${(amount / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${cur}` }
    }
    case 'mutation_component': {
      // parts: "1,000 Rare Wires", with the part's picture
      const id = String(r.item_id ?? it._id ?? '')
      const part = PART_IDS[id]
      const what = part ? `${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]}` : text(it.name) || 'Parts'
      return { ...base, label: `${amount.toLocaleString()} ${what}`, image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null }
    }
    default: {
      // utility items, gym equipment, …: their own name and picture when the response has them
      const generic = /title|reward|item$/i.test(text(r.title))
      const what = text(it.name) || text(it.title) || (!generic && text(r.title)) || text(r.title) || String(r.currency || r.type || 'Reward')
      const m: Obj = isObj(it.media) ? it.media : {}
      const media = String(m.preview_url ?? m.preview_images?.preview_url ?? m.small_icon_url ?? m.img_url ?? m.image_url ?? '')
      const id = String(r.item_id ?? it._id ?? '')
      // utility items' and batteries' pictures are at a fixed place by id
      const byId = !id ? null : r.type === 'utility_item' ? `https://static.rollercoin.com/static/img/market/utility_items/${id}.gif`
        : r.type === 'battery' ? `https://static.rollercoin.com/static/img/market/batteries/${id}.png` : null
      return { ...base, label: amount > 1 ? `${what} x${amount.toLocaleString()}` : what,
        image: media ? (/^https?:/.test(media) ? media : `https://static.rollercoin.com/${media.replace(/^\//, '')}`) : byId }
    }
  }
}

/** user stats: look for XP / level / multiplier anywhere in a small object */
function statsFrom(o: unknown, out: UserStats, depth = 0) {
  if (!isObj(o) || depth > 3) return
  for (const [k, v] of Object.entries(o)) {
    const x = n(v)
    if (x !== null) {
      if (/^(xp|user_xp|total_xp|current_xp|points)$/i.test(k)) out.xp = x
      else if (/^(level|user_level|current_level)$/i.test(k)) out.level = x
      else if (/^(multiplier|user_multiplier|current_multiplier)$/i.test(k)) out.multiplier = x / 100
    } else if (isObj(v)) statsFrom(v, out, depth + 1)
  }
}

export function parseProgression(textIn: string): ProgressionData & { user: UserStats } {
  const chunks = jsonChunks(textIn).map(unwrap)
  if (!chunks.length) throw new Error('No JSON found. Paste the Response body (it starts with { ).')

  const out: ProgressionData & { user: UserStats } = {
    id: null, name: null, start: null, end: null, maxLevel: null, maxMultiplier: null,
    levels: [], tasks: [], multipliers: [], user: { xp: null, level: null, multiplier: null },
  }

  for (const c of chunks) {
    // progression-event
    if (isObj(c) && (Array.isArray(c.levels_config) || Array.isArray(c.rewards) || isObj(c.event))) {
      const ev: Obj = isObj(c.event) ? c.event : {}
      out.id = ev._id ?? out.id
      out.name = (text(ev.title) || text(ev.description)) || out.name
      out.start = ev.start_date ?? out.start
      out.end = ev.end_date ?? out.end
      out.maxLevel = n(ev.max_level) ?? out.maxLevel
      out.divider = n(ev.divider) ?? out.divider ?? null
      out.maxMultiplier = n(ev.max_multiplier) !== null ? n(ev.max_multiplier)! / 100 : out.maxMultiplier
      const rewards = new Map<number, EventReward[]>()
      for (const r of (Array.isArray(c.rewards) ? c.rewards : []).filter(isObj)) {
        const lvl = n(r.required_level) ?? 0
        rewards.set(lvl, [...(rewards.get(lvl) ?? []), reward(r)])
      }
      const cfg = (Array.isArray(c.levels_config) ? c.levels_config : []).filter(isObj)
      out.levels = cfg.map(l => ({ level: n(l.level) ?? 0, xp: n(l.required_xp) ?? 0, levelXp: n(l.level_xp) ?? 0, rewards: rewards.get(n(l.level) ?? 0) ?? [] }))
        .sort((a, b) => a.level - b.level)
      continue
    }
    // tasks-list (puzzle event): { tasks: [{ title, count_repeats, reward: { type: "spin", item_id } }] }
    if (isObj(c) && Array.isArray(c.tasks) && c.tasks.some((t: unknown) => isObj(t) && isObj((t as Obj).reward))) {
      const items = (c.tasks as unknown[]).filter(isObj)
      // the spins come in a few kinds (different item ids); number them 1, 2, 3… in id order
      const kinds = [...new Set(items.map(t => String(t.reward?.item_id ?? '')).filter(Boolean))].sort()
      for (const o of items.sort((a, b) => (n(a.task_position) ?? 0) - (n(b.task_position) ?? 0))) {
        const rw: Obj = o.reward ?? {}
        const tier = kinds.indexOf(String(rw.item_id ?? '')) + 1
        const amt = n(rw.amount) ?? 1
        // RLT amounts come in small units (9000000 = 9 RLT)
        const small = /rlt|exchange|spend/i.test(String(o.type ?? ''))
        const count = (n(o.count_repeats) ?? 0) / (small ? 1e6 : 1)
        const id = String(o.id ?? o._id)
        if (o.progress !== undefined || o.is_claimed !== undefined) {
          out.user.tasks = { ...(out.user.tasks ?? {}), [id]: { progress: (n(o.progress) ?? 0) / (small ? 1e6 : 1), claimed: !!o.is_claimed } }
        }
        const what = String(rw.type ?? '') === 'spin' ? `spin${amt === 1 ? '' : 's'}` : (text(rw.title) || String(rw.type ?? 'reward'))
        out.tasks.push({
          id, type: String(o.type ?? ''), title: clean(text(o.title)), description: clean(text(o.description)),
          xp: 0, places: [], excluded: [], count, tier: tier || undefined,
          reward: `${amt} ${what}${tier && kinds.length > 1 ? ` (tier ${tier})` : ''}`,
        })
      }
      out.end = c.end_date ?? out.end
      continue
    }
    // puzzle board (the "progress" response): [{ item_type, cells, sort, amount, currency, item_info }]
    if (Array.isArray(c) && c.some(o => isObj(o) && 'item_type' in o && 'cells' in o)) {
      out.board = (c as unknown[]).filter(isObj).map(o => {
        const it: Obj = isObj(o.item_info) ? o.item_info : {}
        const type = String(o.item_type ?? '')
        const amount = n(o.amount) ?? 1
        const base = { id: String(o._id ?? o.item_id ?? Math.random()), sort: n(o.sort) ?? 0, cells: n(o.cells) === 2 ? 2 : 1, type }
        if (type === 'miner') {
          const filename = String(it.filename ?? '')
          return { ...base, label: text(it.name) || text(o.title), image: filename ? `https://static.rollercoin.com/static/img/market/miners/${filename}.gif` : null,
            miner: { power: n(it.power) ?? 0, bonus: (n(it.power_percent) ?? 0) / 100, level: n(it.level) ?? 0, filename } }
        }
        if (type === 'money') return { ...base, label: `${(amount / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${String(o.currency || '')}`.trim(), image: null }
        if (type === 'mutation_component') {
          // parts: the rarity comes from the part's id (item_info only says "Fan"), and so does the picture
          const pid = String(o.item_id ?? it._id ?? '')
          const lvl = n(it.level)
          const byLevel = lvl != null ? Object.entries(PART_IDS).find(([, p]) => p.part === String(it.type ?? text(it.name)).toLowerCase().replace(/s$/, '') && RARITIES.indexOf(p.rarity) === lvl)?.[0] : undefined
          const id = PART_IDS[pid] ? pid : byLevel ?? ''
          const part = PART_IDS[id]
          // RollerCoin's own name ("Wire"), with the rarity in front: "Common Wire x60"
          const own = text(it.name) || (part ? PART_LABELS[part.part] : 'Parts')
          const name = part ? `${RARITY_LABELS[part.rarity]} ${own}` : own
          return { ...base, label: `${name} x${amount.toLocaleString()}`, image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null }
        }
        const media = isObj(it.media) ? String(it.media.preview_url ?? it.media.small_icon_url ?? '') : ''
        const name = text(it.name) || text(o.title) || type
        return { ...base, label: amount > 1 || type === 'utility_item' ? `${name} x${amount}` : name,
          image: media ? `https://static.rollercoin.com/${media.replace(/^\//, '')}` : null }
      }).sort((a, b) => a.sort - b.sort)
      continue
    }
    if (Array.isArray(c) && c.some(isObj)) {
      const items = c.filter(isObj)
      // progression-multiplier-tasks
      if (items.some(o => 'multiplier' in o)) {
        for (const o of items) out.multipliers.push({
          id: String(o.id ?? o._id), type: String(o.type ?? ''), title: clean(text(o.title)),
          perUnit: (n(o.multiplier) ?? 0) / 100, amount: n(o.amount) || 1,
          ttlHours: n(o.ttl_time) ? n(o.ttl_time)! / 3600000 : null,
        })
        continue
      }
      // progression-tasks
      if (items.some(o => 'xp_reward' in o)) {
        for (const o of items.sort((a, b) => (n(a.sort) ?? 0) - (n(b.sort) ?? 0))) out.tasks.push({
          id: String(o.id ?? o._id), type: String(o.type ?? ''), title: clean(text(o.title)), description: clean(text(o.description)),
          xp: n(o.xp_reward) ?? 0,
          places: Array.isArray(o.additional_data?.places) ? o.additional_data.places : [],
          excluded: Array.isArray(o.additional_data?.excluded_places) ? o.additional_data.excluded_places : [],
        })
        continue
      }
    }
    // progression-user-stats (or anything else small with XP in it)
    statsFrom(c, out.user)
  }

  const dedupe = <T extends { id: string }>(a: T[]) => [...new Map(a.map(x => [x.id, x])).values()]
  out.tasks = dedupe(out.tasks)
  out.multipliers = dedupe(out.multipliers)
  if (!out.levels.length && !out.tasks.length && !out.multipliers.length && out.user.xp === null && !out.user.tasks && !out.board?.length)
    throw new Error('Found JSON, but no levels, tasks, multipliers or XP in it.')
  return out
}

/** Your multiplier after exchanging `exchanged` RLT (base x1, capped at the event max). */
export function multiplierFor(tasks: MultiplierTask[], exchanged: number, max: number | null): number {
  const add = tasks.reduce((a, t) => a + Math.floor(exchanged / t.amount) * t.perUnit, 0)
  const m = 1 + add
  return max ? Math.min(max, m) : m
}

/** level reached with this much XP (0 = none yet) */
export const levelAt = (levels: EventLevel[], xp: number) => levels.filter(l => xp >= l.xp).length

/** saved event data from before: "50.000 Ph/s power for 7 days" reads "50.000 Ph/s for 7 days" now */
export function tidyRewardLabels<T>(data: T): T {
  if (data == null) return data
  try { return JSON.parse(JSON.stringify(data).replace(/("label":"[\d.,]+ [A-Za-z]?h\/s) power\b/g, '$1')) } catch { return data }
}
