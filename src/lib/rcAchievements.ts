/**
 * RollerCoin's achievements list (/api/main/achievements/tasks, login-only; the same for everyone):
 *   { data: { total, achievements: { [category]: [{ id, type, level, max_level, count_repeats, title, description,
 *     additional_data: { game_id | provider_title | pet_name | quest_type }, media: { preview_url },
 *     reward: { type: money|miner|battery, currency, amount, item_id, title, level, power, percent_bonus, filename } }] } } }
 * One entry per level; this groups them into achievements with their levels.
 */

export interface AchievementReward {
  type: string                // money | miner | battery | …
  label: string               // "8 RLT", "Galea B.C.", "25 Batteries"
  amount: number              // coins in whole units; count for the rest
  currency?: string           // RLT / RST for money
  miner?: { name: string; power: number; bonus: number; level: number; filename: string | null }
}
export interface AchievementLevel { level: number; count: number; title: string; image: string | null; reward: AchievementReward | null }
export interface Achievement {
  type: string
  category: string
  name: string                // "Win Crypto Hex games", the levels' shared goal
  unit: 'rlt' | 'power' | 'percent' | 'count'
  maxLevel: number
  levels: AchievementLevel[]
}
export interface AchievementList { total: number | null; categories: string[]; achievements: Achievement[]; savedAt?: string }

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => (v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? (v.en || Object.values(v).find(x => typeof x === 'string' && x) || '') : '')

// game names by the game's slug in the type ("game_by_number_crypto_hex")
const GAME_NAMES: Record<string, string> = {
  '2048_coins': '2048 Coins', 'coin-flip': 'Coin Flip', 'coin-match': 'Coin Match', coin_fisher: 'Coin Fisher', coinclick: 'CoinClick',
  crypto_hamster: 'Crypto Hamster', crypto_hex: 'Crypto Hex', cryptonoid: 'Cryptonoid', 'dr._hamster': 'Dr. Hamster', flappy_rocket: 'Flappy Rocket',
  hamster_climber: 'Hamster Climber', lambo_rider: 'Lambo Rider', mission_hampossible: 'Mission Hampossible', token_blaster: 'Token Blaster', token_surfer: 'Token Surfer',
}
const gameName = (type: string) => {
  const slug = type.replace(/^game_by_number_/, '')
  return GAME_NAMES[slug] ?? slug.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

/** what a level's count is: RLT in small units, power in Gh/s, a bonus %, or a plain count */
function unitOf(type: string): Achievement['unit'] {
  if (/rlt|amount_spent|offers_amount/i.test(type)) return 'rlt'
  if (/power/i.test(type) && !/bonus/i.test(type)) return 'power'
  if (/bonus/i.test(type)) return 'percent'
  return 'count'
}

const fmtNum = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 6 })
function hashrate(gh: number): string {
  const units = ['Gh/s', 'Th/s', 'Ph/s', 'Eh/s', 'Zh/s', 'Yh/s']
  let v = gh, i = 0
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return `${fmtNum(Math.round(v * 1000) / 1000)} ${units[i]}`
}
export function countText(a: Pick<Achievement, 'unit'>, count: number): string {
  if (a.unit === 'rlt') return `${fmtNum(count / 1e6)}`
  if (a.unit === 'power') return hashrate(count)
  return fmtNum(count)
}

function reward(r: unknown): AchievementReward | null {
  if (!isObj(r)) return null
  const type = String(r.type ?? '')
  const amount = n(r.amount) ?? 1
  if (type === 'money') {
    const cur = String(r.currency || 'RLT').toUpperCase()
    return { type, amount: amount / 1e6, currency: cur, label: `${fmtNum(amount / 1e6)} ${cur}` }
  }
  if (type === 'miner') {
    const name = text(r.title) || 'Miner'
    return { type, amount, label: name, miner: { name, power: n(r.power) ?? 0, bonus: (n(r.percent_bonus) ?? 0) / 100, level: n(r.level) ?? 0, filename: r.filename ? String(r.filename) : null } }
  }
  if (type === 'battery') return { type, amount, label: `${fmtNum(amount)} ${amount === 1 ? 'Battery' : 'Batteries'}` }
  const what = text(r.title) || type
  return { type, amount, label: amount > 1 ? `${fmtNum(amount)} ${what}` : what }
}

/** the shared goal of an achievement's levels: its title without the number */
function nameOf(type: string, sample: Obj): string {
  const ad: Obj = isObj(sample.additional_data) ? sample.additional_data : {}
  if (type === 'games') return 'Win any games'
  if (/^game_by_number_/.test(type)) return `Win ${gameName(type)} games`
  if (ad.provider_title) return `Get RLT from TaskWall ${ad.provider_title}`
  if (ad.pet_name && /expedition/i.test(type)) return `Send ${ad.pet_name} on expeditions`
  // the template ("Craft {count_repeats} items…") minus its number; titles have the number written in
  const t = [text(sample.description), text(sample.title)].find(x => x.includes('{count_repeats}')) ?? text(sample.title).replace(/\b\d[\d,.]*\s+/, '')
  return t.replace(/\s*\{count_repeats\}\s+(times|hours)\s*$/i, '').replace(/\{count_repeats\}\s*/g, '').replace(/\{\w+\}\s*/g, '').replace(/\s+/g, ' ').trim()
}

function titleOf(type: string, e: Obj, unit: Achievement['unit']): string {
  const ad: Obj = isObj(e.additional_data) ? e.additional_data : {}
  const count = countText({ unit }, n(e.count_repeats) ?? 0)
  const raw = text(e.description) || text(e.title)
  return raw.replace(/\{count_repeats\}/g, count)
    .replace(/\{game_name\}/g, type === 'games' ? 'any' : gameName(type))
    .replace(/\{provider_title\}/g, String(ad.provider_title ?? ''))
    .replace(/\{(\w+)\}/g, (m, k) => (ad[k] !== undefined ? String(ad[k]) : m))
    .replace(/\s+/g, ' ').trim()
}

export function parseAchievements(textIn: string): AchievementList {
  let j: any
  try { j = JSON.parse(textIn.trim()) } catch { throw new Error('This is not JSON. Paste the Response of achievements/tasks (it starts with { ).') }
  const d = isObj(j?.data) ? j.data : j
  const cats = isObj(d?.achievements) ? d.achievements : null
  if (!cats) throw new Error('No achievements found. Paste the Response of /api/main/achievements/tasks.')
  const out: Achievement[] = []
  for (const [category, list] of Object.entries(cats)) {
    if (!Array.isArray(list)) continue
    const byType = new Map<string, Obj[]>()
    for (const e of list.filter(isObj)) byType.set(String(e.type), [...(byType.get(String(e.type)) ?? []), e])
    for (const [type, entries] of byType) {
      const unit = unitOf(type)
      const levels = entries.map(e => ({
        level: n(e.level) ?? 0,
        count: n(e.count_repeats) ?? 0,
        title: titleOf(type, e, unit),
        image: isObj(e.media) && e.media.preview_url ? `https://static.rollercoin.com${String(e.media.preview_url).replace(/^(?!\/)/, '/')}` : null,
        reward: reward(e.reward),
      })).sort((a, b) => a.level - b.level)
      out.push({ type, category, name: nameOf(type, entries[0]), unit, maxLevel: n(entries[0].max_level) ?? levels.length, levels })
    }
  }
  const categories = Object.keys(cats)
  return { total: n(d.total), categories, achievements: out }
}
