import { formatHashrate, RC } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { PART_IDS, PART_LABELS, RARITY_LABELS } from '../../../constants'
import type { EventReward, BoardTile } from '../../../lib/rcEvents'

/**
 * "Total rewards" for an event: everything its levels give added up (miners' power and bonus, coins per
 * currency, parts per kind, items per name), and for a puzzle also everything on its board.
 */

export interface TotalChip { key: string; value: string; label: string; icon?: string | null; cls?: string; extra?: { power: string; bonus: string } }

const byName = (files: Record<string, string>) => Object.fromEntries(Object.entries(files).map(([p, url]) => [p.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase(), url]))
const REWARD_ICONS = byName(import.meta.glob('../../../assets/rewards/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
const COIN_ICONS = byName(import.meta.glob('../../../assets/coins/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
const coinIcon = (cur: string) => REWARD_ICONS[cur.toLowerCase()] ?? COIN_ICONS[cur.toLowerCase()] ?? null
const fmt = (x: number) => x.toLocaleString('en-US', { maximumFractionDigits: 2 })
const plural = (name: string, n: number) => (n > 1 && !/(s|\d)$/i.test(name) ? `${name}s` : name)   // not "Vice Rack 8s"

/** the miners, coins and items added up into chips */
function chipsFrom(
  miners: { power: number; bonus: number }[],
  coins: Map<string, number>,
  items: Map<string, { count: number; icon?: string | null; label?: string; plain?: boolean; group?: number }>,
): TotalChip[] {
  const out: TotalChip[] = []
  if (miners.length) {
    // one chip: "3 miners · 10.500 Eh/s | 242%"
    const power = formatHashrate(miners.reduce((a, m) => a + m.power, 0))
    const bonus = `${fmt(miners.reduce((a, m) => a + m.bonus, 0))}%`
    out.push({ key: 'miners', value: `${miners.length}`, label: `miner${miners.length === 1 ? '' : 's'}`, extra: { power, bonus } })
  }
  for (const [cur, amount] of coins) out.push({ key: `coin-${cur}`, value: fmt(amount), label: cur, icon: coinIcon(cur) })
  // same kinds together: parts, batteries, items, boxes, racks, cosmetics, hamsters, then the rest
  const sorted = [...items].sort(([a, x], [b, y]) => (x.group ?? 8) - (y.group ?? 8) || a.localeCompare(b))
  for (const [name, it] of sorted) out.push({ key: `item-${name}`, value: it.plain ? fmt(it.count) : `×${fmt(it.count)}`, label: it.label ?? plural(name, it.count), icon: it.icon })
  return out
}

/** a level reward's picture, for the item chips */
export type ImageOf = (r: EventReward) => string | null

/** nameOf: the reward's display name, when the event view words it better than the saved label */
export function levelTotals(rewards: EventReward[], imageOf?: ImageOf, nameOf?: (r: EventReward) => string): TotalChip[] {
  const miners: { power: number; bonus: number }[] = []
  const coins = new Map<string, number>()
  const items = new Map<string, { count: number; icon?: string | null; label?: string; plain?: boolean; group?: number }>()
  const add = (key: string, n: number, icon?: string | null, label?: (n: number) => string, plain = false, group = 8) => {
    const it = items.get(key) ?? { count: 0, icon, plain, group }
    it.count += n
    if (label) it.label = label(it.count)
    items.set(key, it)
  }
  const powerByDays = new Map<string, number>()
  for (const r of rewards) {
    if (r.miner) { miners.push({ power: r.miner.power, bonus: r.miner.bonus }); continue }
    if (r.type === 'money') {
      const cur = (r.label.split(' ').pop() ?? 'RLT').toUpperCase()
      coins.set(cur, (coins.get(cur) ?? 0) + r.amount / 1e6)
      continue
    }
    const part = r.type === 'mutation_component' && r.itemId ? PART_IDS[r.itemId] : null
    if (part) {
      const name = `${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]}`
      add(name, r.amount, RC.partImage(r.itemId!), () => name, true, 1)   // parts stay singular: "600 Rare Fan"
      continue
    }
    if (r.type === 'power') {
      const days = r.label.match(/for ([\d.]+) days?/)?.[1]
      powerByDays.set(days ?? '', (powerByDays.get(days ?? '') ?? 0) + r.amount)   // Gh/s, by how long it lasts
      continue
    }
    if (r.type === 'season_pass_xp') { add('Season Pass XP', r.amount, REWARD_ICONS.season_xp, () => 'Season Pass XP', true, 9); continue }
    if (r.type === 'battery') { add('Battery', r.amount, REWARD_ICONS.battery, n => (n === 1 ? 'Battery' : 'Batteries'), false, 2); continue }
    // boxes and items: by name ("Common Wires Case", "Speed Up Item")
    const shown = nameOf?.(r) ?? r.label
    const m = shown.match(/^(.*?)\s*x([\d,]+)$/i) ?? shown.match(/^([\d,]+)\s+(.+)$/)
    const name = m ? (/^\d/.test(m[1]) ? m[2] : m[1]).trim() : shown
    const group = r.type === 'utility_item' ? 3 : r.type === 'mystery_box' ? 4 : r.type === 'rack' || r.rack ? 5
      : r.type === 'hat' || r.type === 'trophy' || r.type === 'appearance' ? 6 : r.type === 'pet' ? 7 : 8
    add(name, r.amount > 1 ? r.amount : 1, imageOf?.(r) ?? (r.image ? rcImg(r.image) : null), undefined, false, group)
  }
  const chips = chipsFrom(miners, coins, items)
  const power = [...powerByDays].map(([days, gh]): TotalChip => ({ key: `power-${days}`, value: formatHashrate(gh), label: `bonus power${days ? ` (${days}d)` : ''}`, icon: REWARD_ICONS.power }))
  const at = chips.findIndex(c => c.key.startsWith('coin-') || c.key.startsWith('item-'))   // power goes with the miners
  chips.splice(at < 0 ? chips.length : at, 0, ...power)
  return chips
}

export function boardTotals(board: BoardTile[]): TotalChip[] {
  const miners: { power: number; bonus: number }[] = []
  const coins = new Map<string, number>()
  const items = new Map<string, { count: number; icon?: string | null; label?: string; plain?: boolean; group?: number }>()
  let power = 0
  for (const t of board) {
    if (t.miner) { miners.push({ power: t.miner.power, bonus: t.miner.bonus }); continue }
    if (t.type === 'money') {
      const m = t.label.match(/^([\d.,]+)\s*(\w+)/)
      if (m) coins.set(m[2].toUpperCase(), (coins.get(m[2].toUpperCase()) ?? 0) + Number(m[1].replace(/,/g, '')))
      continue
    }
    const m = t.label.match(/^(.*?)\s*x([\d,]+)$/i)
    const name = (m ? m[1] : t.label).trim(), n = m ? Number(m[2].replace(/,/g, '')) : 1
    if (t.type === 'power') { power += n; continue }   // bonus power in Gh/s
    const part = t.type === 'mutation_component'
    const key = name                                     // "Fan x80" + "Fan x150" → "230 Fan"
    const it = items.get(key) ?? { count: 0, icon: t.image ? rcImg(t.image) : null, plain: part, label: part ? key : undefined, group: part ? 1 : 8 }
    it.count += n; items.set(key, it)
  }
  const chips = chipsFrom(miners, coins, items)
  if (power) chips.push({ key: 'power', value: formatHashrate(power), label: 'bonus power', icon: REWARD_ICONS.power })
  return chips
}

export function Chips({ chips, size = 'md' }: { chips: TotalChip[]; size?: 'md' | 'lg' }) {
  if (!chips.length) return <p className="text-xs text-slate-500">No rewards.</p>
  const lg = size === 'lg'
  return (
    <div className={`flex flex-wrap ${lg ? 'gap-2' : 'gap-1.5'}`}>
      {chips.map(c => (
        <span key={c.key} className={`inline-flex items-center rounded-lg bg-black/30 whitespace-nowrap ${lg ? 'gap-2 px-3 py-2 text-base' : 'gap-1.5 px-2.5 py-1.5 text-sm'}`}>
          {c.icon && <img src={c.icon} alt="" className={`${lg ? 'h-8 w-8' : 'h-6 w-6'} object-contain`} loading="lazy" onError={e => { e.currentTarget.style.display = 'none' }} />}
          <b className={`tabular-nums ${c.cls ?? 'text-white'}`}>{c.value}</b><span className="text-slate-300">{c.label}</span>
          {c.extra && <span className="tabular-nums text-slate-300">· <b className="text-white">{c.extra.power}</b> | <b className="text-cyan-300">{c.extra.bonus}</b></span>}
        </span>
      ))}
    </div>
  )
}

/** the "Total rewards" card: one titled row of chips per section */
export function TotalsCard({ sections }: { sections: { title: string; chips: TotalChip[] }[] }) {
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 space-y-2.5">
      <h4 className="font-display font-bold text-amber-200">Total rewards</h4>
      {sections.map(s => (
        <div key={s.title} className="space-y-1.5">
          {sections.length > 1 && <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{s.title}</p>}
          <Chips chips={s.chips} />
        </div>
      ))}
    </div>
  )
}
