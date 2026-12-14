import { jsonChunks } from './rcRacks'
import { formatHashrate } from './utils'
import { PART_IDS, PART_LABELS, RARITY_LABELS } from '../constants'

/**
 * Season Pass data from RollerCoin's login-only responses, pasted as text
 * (several at once is fine; only Response bodies, never request headers):
 *
 *   event-config                   { season: { _id, title, description, season_content,
 *                                    max_general_levels_count, youtube_id, start_date, end_date,
 *                                    level_step, max_xp }, season_pass: { ... } }
 *   user-rewards?skip=0&limit=20   { items: [{ id, type, required_xp, required_level, amount,
 *                                    ttl_time, item_id, currency, product, pass_level, ... }] }
 *                                  pass_level: 1 = Free, 2 = Event Pass
 */

export interface SeasonReward {
  id: string
  level: number
  isFree: boolean
  isExtra: boolean
  xp?: number | null
  type: string
  label: string
  amount: number
  itemId: string | null
  image?: string | null
  miner?: { name: string; power: number; bonus: number; level: number; filename: string | null; sellable?: boolean }
  rack?: { name: string; cells: number | null; bonus?: number; sellable?: boolean }
  pet?: { name: string; health?: number; strength?: number; luck?: number; ult?: string | null }
  box?: { title: string; items: string[]; contents?: { name: string; amount: number }[] }
}

export interface SeasonPassData {
  id: string | null
  name: string | null
  subtitle: string | null
  mainDescription: string | null
  secondDescription: string | null
  youtubeId: string | null
  banner: string | null
  start: string | null
  end: string | null
  maxGeneralLevels: number | null
  levelStep: number | null
  maxXp: number | null
  /** autocomplete prices in RLT (RollerCoin's /api/market/offers is login-only, so typed in admin):
   *  totalPrice at level 1, then levelPrice less for each level after */
  totalPrice?: number | null
  levelPrice?: number | null
  /** 2 = bonuses read as RollerCoin sends them; older saves have miner bonus 100× too big */
  v?: number
  rewards: SeasonReward[]
}

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || Object.values(v).find(x => typeof x === 'string' && x) || '') : '')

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

/** a trophy's picture name ("s27_trophy_5ca1…"): file_name on RollerCoin's page, else any trophy-like name in its data */
function trophyFile(it: Obj): string | null {
  const direct = it.file_name ?? it.filename ?? it.fileName
  if (typeof direct === 'string' && direct) return direct.replace(/\.png$/i, '')
  let found: string | null = null
  const walk = (v: unknown, depth: number) => {
    if (found || depth > 4) return
    if (typeof v === 'string') {
      const m = v.match(/(?:^|\/)([\w-]*trophy[\w-]*)(?:\.png)?(?:\?.*)?$/i)
      if (m && /_/.test(m[1])) found = m[1]
    } else if (Array.isArray(v)) v.forEach(x => walk(x, depth + 1))
    else if (isObj(v)) Object.values(v).forEach(x => walk(x, depth + 1))
  }
  walk(it, 0)
  return found
}

const staticUrl = (path: string) => (/^https?:/.test(path) ? path : `https://static.rollercoin.com/${path.replace(/^\//, '')}`)

/** RollerCoin's "can be sold on the marketplace" flag, when the item has one */
const sellableOf = (it: Obj, r: Obj): boolean | undefined => {
  const v = it.is_can_be_sold_on_mp ?? it.is_can_be_sold ?? it.sellable ?? r.is_can_be_sold_on_mp
  return typeof v === 'boolean' ? v : undefined
}

function parseRewardPayload(r: Obj): Omit<SeasonReward, 'id' | 'level' | 'isFree' | 'isExtra' | 'xp'> {
  const rawType = String(r.type ?? r.item_type ?? r.reward_type ?? '')
  const it: Obj = isObj(r.product) ? r.product : isObj(r.item) ? r.item : isObj(r.item_info) ? r.item_info : {}
  const amount = n(r.amount) ?? 1
  const itemId = r.item_id ?? r.itemId ?? it._id ?? it.id ?? null
  const base = { type: rawType, amount, itemId: itemId != null ? String(itemId) : null }

  switch (rawType) {
    case 'miner': {
      const name = text(it.name) || text(it.title) || 'Miner'
      const filename = it.filename ? String(it.filename) : null
      return {
        ...base,
        label: name,
        image: filename ? `https://static.rollercoin.com/static/img/market/miners/${filename}.gif` : null,
        miner: {
          name,
          power: n(it.power) ?? 0,
          // RollerCoin sends bonus ×100 (percent: 200 = 2%)
          bonus: (n(it.bonus) ?? n(it.power_percent) ?? n(it.percent) ?? 0) / 100,
          level: n(it.level) ?? 0,
          filename,
          sellable: sellableOf(it, r),
        },
      }
    }
    case 'rack': {
      const name = text(it.name) || text(it.title) || (!/\{/.test(text(r.title)) ? text(r.title) : '') || 'Rack'
      const id = it._id ?? r.item_id ?? r.itemId
      const bonusRaw = n(it.bonus) ?? n(it.power_percent) ?? n(it.percent)
      return {
        ...base,
        label: name,
        image: id ? `https://static.rollercoin.com/static/img/market/racks/${id}.png` : null,
        rack: {
          name,
          cells: n(it.capacity) ?? n(it.cells),
          bonus: bonusRaw != null ? bonusRaw : undefined,
          sellable: sellableOf(it, r),
        },
      }
    }
    case 'pet': {
      const name = text(it.title) || text(it.name) || text(r.additional_title) || (!/\{/.test(text(r.title)) ? text(r.title) : '') || 'Hamster'
      const idleUrl: string | undefined = it.media?.preview?.idle_url || it.media?.preview_url || it.media?.idle_url
      const ch: Obj = isObj(it.characteristics) ? it.characteristics : {}
      const ult = Array.isArray(it.ultimate_abilities) && it.ultimate_abilities[0]?.code
        ? String(it.ultimate_abilities[0].code).replace(/_/g, ' ')
        : null
      return {
        ...base,
        label: name,
        image: idleUrl ? staticUrl(idleUrl) : null,
        pet: {
          name,
          health: n(ch.health?.default ?? ch.health) ?? undefined,
          strength: n(ch.strength?.default ?? ch.strength) ?? undefined,
          luck: n(ch.luck?.default ?? ch.luck) ?? undefined,
          ult,
        },
      }
    }
    case 'mystery_box': {
      const title = text(it.title) || text(it.name) || (!/\{/.test(text(r.title)) ? text(r.title) : '') || 'Loot box'
      const list = (Array.isArray(it.items) ? it.items : []).filter(isObj)
      const contents = list.map((x: Obj) => ({
        name: text(x.item_info?.name) || text(x.name) || String(x.type ?? ''),
        amount: n(x.amount) ?? 1,
      }))
      const items = contents.map(c => (c.amount > 1 ? `${c.amount.toLocaleString()} ${c.name}` : c.name))
      const media: string | undefined = it.media?.box_image_url || it.media?.box_url || it.media?.cover_url || it.media?.preview_url
      return {
        ...base,
        label: title,
        image: media ? staticUrl(media) : null,
        box: { title, items, contents },
      }
    }
    case 'season_pass_xp':
    case 'season_xp':
      return { ...base, label: `${amount.toLocaleString()} Season XP` }
    case 'power': {
      const days = n(r.ttl_time) ? Math.round(n(r.ttl_time)! / 86400000 * 10) / 10 : null
      return { ...base, label: `${formatHashrate(amount)} power${days ? ` for ${days} day${days === 1 ? '' : 's'}` : ''}` }
    }
    case 'money': {
      const cur = String(r.currency || 'RLT')
      const div = cur === 'SAT' ? 1e10 : 1e6
      const disp = cur === 'SAT' ? 'BTC' : cur === 'TWCOIN' ? 'TWT' : cur
      return { ...base, label: `${(amount / div).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${disp}` }
    }
    case 'mutation_component': {
      const id = String(base.itemId ?? '')
      const part = PART_IDS[id]
      const what = part ? `${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]}` : text(it.name) || 'Parts'
      return {
        ...base,
        label: `${amount.toLocaleString()} ${what}`,
        image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null,
      }
    }
    default: {
      const rawTitle = text(r.title)
      const generic = /title|reward|item$/i.test(rawTitle) || /\{/.test(rawTitle)
      const what = text(it.name) || text(it.title) || (!generic && rawTitle) || String(r.additional_title || r.currency || rawType || 'Reward')
      const m: Obj = isObj(it.media) ? it.media : isObj(r.media) ? r.media : {}
      const media = String(m.preview_url ?? m.preview?.idle_url ?? m.preview_images?.preview_url ?? m.small_icon_url ?? m.img_url ?? m.image_url ?? r.image ?? r.img ?? '')
      const id = String(base.itemId ?? '')
      const byId = !id ? null
        : rawType === 'utility_item' ? `https://static.rollercoin.com/static/img/market/utility_items/${id}.gif`
        : rawType === 'battery' ? `https://static.rollercoin.com/static/img/market/batteries/${id}.png`
        : rawType === 'hat' ? `https://static.rollercoin.com/static/img/market/hats/${id}.png`
        : rawType === 'appearance' ? `https://static.rollercoin.com/static/img/market/appearances/v2/${id}.png`
        : rawType === 'trophy' && trophyFile(it) ? `https://static.rollercoin.com/static/img/game/room/trophies/${trophyFile(it)}.png`
        : null
      return {
        ...base,
        label: amount > 1 ? `${what} x${amount.toLocaleString()}` : what,
        image: media ? staticUrl(media) : byId,
      }
    }
  }
}

function detectIsFree(entry: Obj): boolean {
  if (entry.pass_level != null && Number.isFinite(Number(entry.pass_level))) {
    return Number(entry.pass_level) === 1
  }
  if (typeof entry.is_free === 'boolean') return entry.is_free
  if (typeof entry.free === 'boolean') return entry.free
  if (typeof entry.is_paid === 'boolean') return !entry.is_paid
  if (typeof entry.is_pass === 'boolean') return !entry.is_pass
  if (typeof entry.is_season_pass === 'boolean') return !entry.is_season_pass
  if (typeof entry.need_pass === 'boolean') return !entry.need_pass
  if (typeof entry.pass_only === 'boolean') return !entry.pass_only
  const track = entry.pass_type ?? entry.type_pass ?? entry.track ?? entry.access_type
  if (typeof track === 'string') return /free/i.test(track)
  return false
}

function extractRewardsArray(c: unknown): Obj[] | null {
  if (Array.isArray(c)) return c.filter(isObj)
  if (!isObj(c)) return null
  for (const k of ['items', 'rewards', 'user_rewards', 'levels', 'extra_levels', 'list']) {
    if (Array.isArray(c[k])) return c[k].filter(isObj)
  }
  return null
}

function normalizeRewardEntries(entries: Obj[]): SeasonReward[] {
  const out: SeasonReward[] = []

  const pushOne = (entry: Obj, payloadObj: Obj, level: number, isFree: boolean, isExtra: boolean, xp: number | null) => {
    const parsed = parseRewardPayload(payloadObj)
    const rawId = entry.id ?? entry._id ?? payloadObj.id ?? payloadObj._id
    const id = rawId != null && String(rawId) !== ''
      ? String(rawId)
      : `${level}:${isFree ? 'free' : 'pass'}:${isExtra ? 'extra' : 'gen'}:${parsed.type}:${parsed.itemId ?? ''}:${parsed.amount}:${parsed.label}`
    out.push({ id, level, isFree, isExtra, xp, ...parsed })
  }

  for (const entry of entries) {
    const level = n(entry.required_level) ?? n(entry.level) ?? n(entry.level_number) ?? n(entry.lvl) ?? 0
    const isExtra = Boolean(entry.is_extra_level ?? entry.is_extra_levels ?? entry.extra_level ?? entry.is_extra)
    const xp = n(entry.required_xp) ?? n(entry.xp) ?? null

    if (Array.isArray(entry.rewards)) {
      for (const sub of entry.rewards.filter(isObj)) {
        const subReward = isObj(sub.reward) ? sub.reward : sub
        const isFree = 'pass_level' in sub || 'is_free' in sub || 'free' in sub || 'is_paid' in sub || 'is_pass' in sub || 'pass_type' in sub || 'type_pass' in sub || 'track' in sub
          ? detectIsFree(sub)
          : detectIsFree(entry)
        pushOne(sub, subReward, level, isFree, isExtra || Boolean(sub.is_extra_level ?? sub.is_extra), xp)
      }
      continue
    }

    if (isObj(entry.free_reward) || isObj(entry.pass_reward)) {
      if (isObj(entry.free_reward)) pushOne(entry.free_reward, entry.free_reward, level, true, isExtra, xp)
      if (isObj(entry.pass_reward)) pushOne(entry.pass_reward, entry.pass_reward, level, false, isExtra, xp)
      continue
    }

    const payloadObj = isObj(entry.reward) ? entry.reward : entry
    if (!payloadObj.type && !payloadObj.item_type && !payloadObj.reward_type && !payloadObj.product && !payloadObj.item && !payloadObj.item_info) continue
    pushOne(entry, payloadObj, level, detectIsFree(entry), isExtra, xp)
  }

  return out
}

export function sortAndDedupeRewards(rewards: SeasonReward[], maxGeneralLevels: number | null): SeasonReward[] {
  const byId = new Map<string, SeasonReward>()
  for (const r of rewards) {
    const isExtra = r.isExtra || (maxGeneralLevels != null && r.level > maxGeneralLevels)
    byId.set(r.id, { ...r, isExtra })
  }
  return [...byId.values()].sort((a, b) =>
    a.level - b.level || Number(b.isFree) - Number(a.isFree) || a.id.localeCompare(b.id)
  )
}

export function parseSeasonPass(textIn: string): SeasonPassData {
  const chunks = jsonChunks(textIn).map(unwrap)
  if (!chunks.length) throw new Error('No JSON found. Paste the Response body (starts with { or [ ).')

  const out: SeasonPassData = {
    id: null,
    name: null,
    subtitle: null,
    mainDescription: null,
    secondDescription: null,
    youtubeId: null,
    banner: null,
    start: null,
    end: null,
    maxGeneralLevels: null,
    levelStep: null,
    maxXp: null,
    v: 2,
    rewards: [],
  }

  let matchedAny = false

  for (const c of chunks) {
    if (isObj(c) && isObj(c.season)) {
      matchedAny = true
      const s = c.season
      out.id = s._id ? String(s._id) : s.id ? String(s.id) : out.id
      out.name = text(s.title) || out.name
      out.subtitle = text(s.description) || out.subtitle
      out.mainDescription = text(s.season_content?.main_description) || out.mainDescription
      out.secondDescription = text(s.season_content?.second_description) || out.secondDescription
      out.youtubeId = typeof s.youtube_id === 'string' && s.youtube_id.trim() ? s.youtube_id.trim() : out.youtubeId
      out.start = s.start_date ?? out.start
      out.end = s.end_date ?? out.end
      out.maxGeneralLevels = n(s.max_general_levels_count) ?? out.maxGeneralLevels
      out.levelStep = n(s.level_step) ?? out.levelStep
      out.maxXp = n(s.max_xp) ?? out.maxXp
      continue
    }

    const arr = extractRewardsArray(c)
    if (arr) {
      const parsed = normalizeRewardEntries(arr)
      if (parsed.length > 0 || arr.length === 0) {
        matchedAny = true
        out.rewards.push(...parsed)
      }
    }
  }

  out.rewards = sortAndDedupeRewards(out.rewards, out.maxGeneralLevels)

  if (!matchedAny || (!out.id && !out.rewards.length)) {
    throw new Error('Could not find Season Pass config (season) or rewards (user-rewards) in this paste.')
  }
  return out
}

export function mergeSeasonPass(old: Partial<SeasonPassData> | null | undefined, add: SeasonPassData): SeasonPassData {
  // an older save's bonuses are 100× too big: fix them before mixing in new rewards
  const o = (old?.rewards ? fixOldSeason(old as SeasonPassData) : old ?? {}) as Partial<SeasonPassData>
  const maxGeneralLevels = add.maxGeneralLevels ?? o.maxGeneralLevels ?? null
  return {
    id: add.id ?? o.id ?? null,
    name: add.name ?? o.name ?? null,
    subtitle: add.subtitle ?? o.subtitle ?? null,
    mainDescription: add.mainDescription ?? o.mainDescription ?? null,
    secondDescription: add.secondDescription ?? o.secondDescription ?? null,
    youtubeId: add.youtubeId ?? o.youtubeId ?? null,
    banner: add.banner ?? o.banner ?? null,
    start: add.start ?? o.start ?? null,
    end: add.end ?? o.end ?? null,
    maxGeneralLevels,
    levelStep: add.levelStep ?? o.levelStep ?? null,
    maxXp: add.maxXp ?? o.maxXp ?? null,
    totalPrice: add.totalPrice ?? o.totalPrice ?? null,
    levelPrice: add.levelPrice ?? o.levelPrice ?? null,
    v: 2,
    rewards: sortAndDedupeRewards([...(o.rewards ?? []), ...(add.rewards ?? [])], maxGeneralLevels),
  }
}

/** seasons saved before bonus values were normalized: fix miner display for older saves */
export function fixOldSeason(d: SeasonPassData): SeasonPassData {
  if ((d.v ?? 1) >= 2) return d
  return {
    ...d, v: 2,
    rewards: d.rewards.map(r => ({
      ...r,
      miner: r.miner ? { ...r.miner, bonus: r.miner.bonus / 100 } : r.miner,
      rack: r.rack,
    })),
  }
}

export interface SeasonLevelGroup {
  level: number
  xp: number | null
  isExtra: boolean
  free: SeasonReward[]
  pass: SeasonReward[]
}

export function groupSeasonRewardsByLevel(rewards: SeasonReward[]): SeasonLevelGroup[] {
  const byLvl = new Map<number, SeasonLevelGroup>()
  for (const r of rewards) {
    const g = byLvl.get(r.level) ?? { level: r.level, xp: r.xp ?? null, isExtra: r.isExtra, free: [], pass: [] }
    if (g.xp == null && r.xp != null) g.xp = r.xp
    if (r.isExtra) g.isExtra = true
    if (r.isFree) g.free.push(r)
    else g.pass.push(r)
    byLvl.set(r.level, g)
  }
  return [...byLvl.values()].sort((a, b) => a.level - b.level)
}
