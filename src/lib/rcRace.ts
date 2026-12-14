import { jsonChunks } from './rcRacks'

/**
 * Race tournament response (login-only, from the race page on rollercoin.com):
 *   { _id, title, date_from, date_to, media: { main_banner, background_img, leader, player, … },
 *     qualification: { date_to, required_points },
 *     user_points, position (-1 = not placed), is_qualified, is_assigned_to_room }
 * The event part is the same for everyone; the user_* / position / is_* part is the player's own.
 */

export interface RaceEvent {
  id: string | null
  name: string | null
  start: string | null
  end: string | null
  banner: string | null
  background: string | null
  qualifyUntil: string | null
  requiredPoints: number | null
  /** rewards per finishing place (from the all-rewards response) */
  rewards?: RacePlace[]
  /** tasks that give points: qualification ones, and ones during the race (from the tasks response) */
  qualificationTasks?: RaceTask[]
  tournamentTasks?: RaceTask[]
}
/** one reward for a finishing place (all-rewards response) */
export interface RaceReward {
  type: string            // miner | money | mutation_component | …
  label: string           // "Blobster", "1,000 RST", "3,000 Wires"
  image: string | null
  miner?: { power: number; bonus: number; level: number; filename: string }
  part?: { id: string; count: number }
}
export interface RacePlace { place: number; rewards: RaceReward[] }
/** a task that gives points: for qualifying, or during the race (tasks response) */
export interface RaceTask { id: string; title: string; points: number; link: string | null }

export interface RaceUser { points: number | null; position: number | null; qualified: boolean | null; assigned: boolean | null }

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || '') : '')

/** all-rewards: { "1": [{ place, item_type, amount, currency, item_info }], "2": [...], … } */
function parseRewards(d: Obj): RacePlace[] {
  const PLURAL: Record<string, string> = { wire: 'Wire', fan: 'Fan', hashboard: 'Hashboard' }   // singular, like RollerCoin
  return Object.entries(d)
    .filter(([k, v]) => /^\d+$/.test(k) && Array.isArray(v))
    .map(([k, v]) => ({
      place: Number(k),
      rewards: (v as unknown[]).filter(isObj).sort((a, b) => (n(a.sort) ?? 0) - (n(b.sort) ?? 0)).map((r): RaceReward => {
        const it: Obj = isObj(r.item_info) ? r.item_info : {}
        const type = String(r.item_type ?? '')
        const amount = n(r.amount) ?? 1
        if (type === 'miner') {
          const filename = String(it.filename ?? '')
          return { type, label: text(it.name) || 'Miner', image: filename ? `https://static.rollercoin.com/static/img/market/miners/${filename}.gif` : null,
            miner: { power: n(it.power) ?? 0, bonus: (n(it.power_percent) ?? 0) / 100, level: n(it.level) ?? 0, filename } }
        }
        if (type === 'money') return { type, label: `${(amount / 1e6).toLocaleString(undefined, { maximumFractionDigits: 6 })} ${String(r.currency || '')}`.trim(), image: null }
        if (type === 'mutation_component') {
          const id = String(r.item_id ?? it._id ?? '')
          const rarity = text(it.rarity_group?.title)
          return { type, label: `${amount.toLocaleString()} ${rarity && rarity !== 'Common' ? rarity + ' ' : ''}${PLURAL[String(it.type)] ?? text(it.name)}`,
            image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null, part: { id, count: amount } }
        }
        return { type, label: `${amount > 1 ? amount.toLocaleString() + ' ' : ''}${text(it.name) || type}`, image: null }
      }),
    }))
    .sort((a, b) => a.place - b.place)
}

/** tasks: { qualification: [...], tournament: [...] }, titles like "Open {amount} VI Box" */
/** RollerCoin's internal task names, as the player sees them on the race page */
const TASK_WORDING: [RegExp, string][] = [[/^purchase[\s_]*tokens?$/i, 'Buy {amount} RLT']]
/** a task's title for the player: "{amount}" filled in, internal names ("Purchase token") reworded */
/** "Purchase token" counts points per 0.001 RLT (1 point each): per RLT bought that's 1,000, as RollerCoin's page shows */
export function raceTaskPoints(raw: string, points: number): number {
  return /^purchase[\s_]*tokens?$/i.test(raw.trim()) && points > 0 && points < 1000 ? points * 1000 : points
}
export function raceTaskTitle(raw: string, amount: number | null): string {
  const fixed = TASK_WORDING.find(([re]) => re.test(raw.trim()))?.[1] ?? raw
  return fixed.replace(/\{amount\}/g, String(amount ?? 1))
}

/** a value at a dot path ("product.percent") */
const at = (o: unknown, path: string): unknown => path.split('.').reduce<unknown>((v, k) => (isObj(v) ? v[k] : undefined), o)
/** a placeholder's value as text: a plain value, or a translated one ({ en: … }) */
const asText = (v: unknown): string | null =>
  typeof v === 'string' ? v : typeof v === 'number' ? String(v) : isObj(v) && typeof v.en === 'string' ? v.en : null
/**
 * Fill a task's placeholders ("Spent {amount} {currency} {place}"). RollerCoin lists in additional_data where each
 * one's value is ("{currency}": "currency", "{percent}": "product.percent"); else a field of the same name.
 * {amount} is left for raceTaskTitle.
 */
function fillPlaceholders(raw: string, t: Obj, view: Obj): string {
  const maps = [t.additional_data, view.additional_data].filter(isObj) as Obj[]
  const extra: Obj = isObj(t.additional_data) ? t.additional_data : {}
  // spend tasks: { balance_key: "RLT", places: ["marketplace"] } reads "RLT on Marketplace" on RollerCoin's page
  const word = (x: string) => x.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
  const known: Record<string, string | null> = {
    currency: typeof extra.balance_key === 'string' ? extra.balance_key.replace(/_SMALL$/i, '') : null,
    place: Array.isArray(extra.places) && extra.places.length ? `on ${extra.places.map((x: unknown) => word(String(x))).join(' or ')}` : null,
  }
  return raw.replace(/\{(\w+)\}/g, (m, k: string) => {
    if (k === 'amount') return m
    if (known[k]) return known[k]!
    for (const map of maps) {
      const path = map[`{${k}}`] ?? map[k]
      if (typeof path === 'string') {
        const v = asText(at(t, path)) ?? asText(at(view, path)) ?? asText(at(t.params, path)) ?? asText(at(t.data, path))
        if (v != null) return v
      }
    }
    for (const src of [view, t, t.params, t.data, t.condition, t.conditions]) {
      const v = isObj(src) ? asText(src[k]) : null
      if (v != null) return v
    }
    return m
  })
}

function parseTasks(list: unknown): RaceTask[] {
  return (Array.isArray(list) ? list : []).filter(isObj).map(t => {
    const view: Obj = isObj(t.view) ? t.view : {}
    // the wording with a placeholder ("Buy {amount} RLT") is what the player sees; plain titles can be internal names
    const raw = [text(view.title), text(view.text), text(t.description), text(t.title)].find(x => /\{\w+\}/.test(x)) || text(t.title)
    const amount = n(view.amount) ?? n(t.count_repeats) ?? n(t.amount)
    const title = raceTaskTitle(fillPlaceholders(raw, t, view), amount).replace(/\s{2,}/g, ' ').trim()
    // view.reward is what the race page shows; points_rewards can be per smaller unit
    const points = n(view.reward) ?? raceTaskPoints(text(t.title), n(t.points_rewards) ?? 0)
    return { id: String(t._id ?? title), title, points, link: typeof t.link === 'string' && /^https:\/\//.test(t.link) ? t.link : null }
  })
}

export function parseRace(textIn: string): RaceEvent & { user: RaceUser } {
  const chunks = jsonChunks(textIn).map(c => (isObj(c) && 'data' in c ? c.data : c))
  const tasksChunk = chunks.find(c => isObj(c) && (Array.isArray(c.qualification) || Array.isArray(c.tournament))) as Obj | undefined
  const qualificationTasks = parseTasks(tasksChunk?.qualification), tournamentTasks = parseTasks(tasksChunk?.tournament)
  // the tournament response (its "qualification" is an object; the tasks response's is a list)
  const found = chunks.find(c => isObj(c) && ((isObj(c.qualification)) || 'user_points' in c || c.faq_type === 'race_event'))
  const rewardsChunk = chunks.find(c => isObj(c) && Object.keys(c).some(k => /^\d+$/.test(k) && Array.isArray((c as Obj)[k])))
  const rewards = isObj(rewardsChunk) ? parseRewards(rewardsChunk) : []
  if (!isObj(found)) {
    if (rewards.length || qualificationTasks.length || tournamentTasks.length) return { id: null, name: null, start: null, end: null, banner: null, background: null, qualifyUntil: null, requiredPoints: null,
      rewards, qualificationTasks, tournamentTasks,
      user: { points: null, position: null, qualified: null, assigned: null } }
    throw new Error('Paste the race tournament Response (it has "qualification" and "user_points" in it) and/or all-rewards.')
  }
  const d = found
  return {
    rewards, qualificationTasks, tournamentTasks,
    id: d._id ?? null,
    name: text(d.title) || null,
    start: d.date_from ?? null,
    end: d.date_to ?? null,
    banner: d.media?.main_banner ?? null,
    background: d.media?.background_img ?? null,
    qualifyUntil: d.qualification?.date_to ?? null,
    requiredPoints: n(d.qualification?.required_points),
    user: {
      points: n(d.user_points),
      position: n(d.position) !== null && n(d.position)! >= 0 ? n(d.position) : null,
      qualified: typeof d.is_qualified === 'boolean' ? d.is_qualified : null,
      assigned: typeof d.is_assigned_to_room === 'boolean' ? d.is_assigned_to_room : null,
    },
  }
}
