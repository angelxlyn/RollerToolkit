import { jsonChunks } from './rcRacks'
import { parseProgression, type EventLevel } from './rcEvents'

/**
 * Voting event (`type=voting_event`):
 *   1. `progression-event?type=voting_event` — base64-encoded progression levels & rewards
 *      (same JSON shape as progression events, though Voting has no XP tasks or multiplier).
 *   2. `list` — the daily voting craft offer (`data.offer`), with `recipes` for the two
 *      competing miners (ticket cost, RLT cost, craft duration, result miner stats).
 * Personal fields (`user_count`, `required_items_available`, `is_in_progress`, `rest_crafts`)
 * are stripped so only shared event data is stored.
 */

export interface VotingTicket {
  itemId: string
  count: number
  image: string | null
}

export interface VotingOption {
  id: string
  name: string
  power: number         // Gh/s
  bonus: number         // %
  level: number
  cells: number
  filename: string | null
  sellable: boolean
  price: number         // whole coins (e.g. 250000 -> 0.25 RLT)
  currency: string
  craftSeconds: number
  tickets: VotingTicket[]
}

export interface VotingOffer {
  id: string
  title: string
  start: string | null
  end: string | null
  options: VotingOption[]
}

/** one side of the vote and what it unlocks if it wins (typed in admin: RollerCoin's data doesn't have it) */
export interface VotingSide {
  name: string
  /** one perk per line, e.g. "🎮 5x Game Power for a limited time" */
  perks: string[]
}

export interface VotingData {
  id: string | null
  name: string | null
  start: string | null
  end: string | null
  maxLevel: number | null
  levels: EventLevel[]
  offers: VotingOffer[]
  /** the two sides, in the same order as each day's two votes (admin) */
  sides?: VotingSide[]
}

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || Object.values(v).find(x => typeof x === 'string' && x) || '') : '')

const staticUrl = (path: string) => (/^https?:/.test(path) ? path : `https://static.rollercoin.com/${path.replace(/^\//, '')}`)

function parseOffer(offer: Obj): VotingOffer | null {
  const id = offer._id ? String(offer._id) : null
  const recipes = Array.isArray(offer.recipes) ? offer.recipes.filter(isObj) : []
  if (!id || !recipes.length) return null

  const options: VotingOption[] = recipes.map((rec, idx) => {
    const res: Obj = isObj(rec.result) ? rec.result : {}
    const reqs = Array.isArray(rec.required_items) ? rec.required_items.filter(isObj) : []
    const tickets: VotingTicket[] = reqs.map(it => {
      const preview = isObj(it.media) ? String(it.media.preview_url || it.media.small_icon_url || '') : ''
      return {
        itemId: String(it.item_id ?? ''),
        count: n(it.count) ?? 1,
        image: preview ? staticUrl(preview) : null,
      }
    })
    const cur = String(rec.currency || 'RLT')
    const rawPrice = n(rec.price) ?? 0
    const div = cur === 'SAT' ? 1e10 : 1e6
    const totalMs = isObj(rec.progress) ? n(rec.progress.total_time) ?? 0 : 0
    const bonusRaw = n(res.bonus) ?? n(res.power_percent) ?? n(res.percent) ?? 0
    return {
      id: String(rec._id ?? rec.offer_id ?? idx),
      name: text(res.name) || text(res.title) || `Option ${idx + 1}`,
      power: n(res.power) ?? 0,
      bonus: bonusRaw / 100,
      level: n(res.level) ?? 0,
      cells: n(res.width) ?? 2,
      filename: res.filename ? String(res.filename) : null,
      sellable: Boolean(res.is_can_be_sold_on_mp),
      price: rawPrice / div,
      currency: cur === 'SAT' ? 'BTC' : cur,
      craftSeconds: Math.round(totalMs / 1000),
      tickets,
    }
  })

  return {
    id,
    title: text(offer.title) || text(offer.description) || 'Daily Vote',
    start: typeof offer.from === 'string' ? offer.from : null,
    end: typeof offer.to === 'string' ? offer.to : null,
    options,
  }
}

export function sortOffers(offers: VotingOffer[]): VotingOffer[] {
  const byId = new Map<string, VotingOffer>()
  for (const o of offers) byId.set(o.id, o)
  return [...byId.values()].sort((a, b) => {
    const ta = a.start ? new Date(a.start).getTime() : 0
    const tb = b.start ? new Date(b.start).getTime() : 0
    return tb - ta || a.id.localeCompare(b.id)
  })
}

export function parseVotingEvent(textIn: string): VotingData {
  const chunks = jsonChunks(textIn)
  if (!chunks.length) throw new Error('No JSON found. Paste progression-event?type=voting_event and/or list.')

  const out: VotingData = {
    id: null,
    name: null,
    start: null,
    end: null,
    maxLevel: null,
    levels: [],
    offers: [],
  }

  for (const raw of chunks) {
    const d = isObj(raw) && 'data' in raw ? raw.data : raw
    if (isObj(d) && isObj(d.offer)) {
      const offer = parseOffer(d.offer)
      if (offer) out.offers.push(offer)
    }
  }

  try {
    const prog = parseProgression(textIn)
    out.id = prog.id
    out.name = prog.name
    out.start = prog.start
    out.end = prog.end
    out.maxLevel = prog.maxLevel
    out.levels = prog.levels
  } catch {
    // list-only paste (no progression-event chunk)
  }

  out.offers = sortOffers(out.offers)
  if (!out.levels.length && !out.offers.length) {
    throw new Error('Could not find Voting progression levels or daily vote offers in this paste.')
  }
  return out
}

export function mergeVoting(old: Partial<VotingData> | null | undefined, add: VotingData): VotingData {
  const o = (old ?? {}) as Partial<VotingData>
  return {
    id: add.id ?? o.id ?? null,
    name: add.name ?? o.name ?? null,
    start: add.start ?? o.start ?? null,
    end: add.end ?? o.end ?? null,
    maxLevel: add.maxLevel ?? o.maxLevel ?? null,
    levels: add.levels.length ? add.levels : o.levels ?? [],
    offers: sortOffers([...(o.offers ?? []), ...add.offers]),
  }
}
