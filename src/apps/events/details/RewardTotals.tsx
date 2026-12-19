import { formatHashrate, RC } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { PART_IDS, PART_LABELS, RARITY_LABELS } from '../../../constants'
import type { EventReward, BoardTile } from '../../../lib/rcEvents'
import { RarityCorner } from '../../../components/RarityIcon'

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

/** totals as a list, one reward per line (the back of the Progression levels panel) */
export function TotalsList({ chips }: { chips: TotalChip[] }) {
  if (!chips.length) return <p className="text-xs text-slate-500">No rewards.</p>
  return (
    <ul className="space-y-1">
      {chips.map(c => (
        <li key={c.key} className="flex items-center gap-3 rounded-lg bg-black/25 px-2.5 py-1.5 text-sm">
          <span className="grid h-8 w-12 shrink-0 place-items-center">
            {c.icon && <img src={c.icon} alt="" className="max-h-8 max-w-12 object-contain" loading="lazy" onError={e => { e.currentTarget.style.display = 'none' }} />}
          </span>
          <span className="min-w-0 leading-tight">
            <b className={`tabular-nums ${c.cls ?? 'text-white'}`}>{c.value}</b> <span className="text-slate-300">{c.label}</span>
            {c.extra && <span className="block text-xs tabular-nums font-semibold"><span className="text-yellow-300">{c.extra.power}</span> <span className="text-slate-500">|</span> <span className="text-cyan-300">{c.extra.bonus}</span></span>}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** the "Total rewards" card: one titled row of chips per section */
export function TotalsCard({ sections }: { sections: { title: string; chips: TotalChip[] }[] }) {
  return (
    <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 space-y-2.5">
      <h4 className="font-display font-bold text-amber-200">Total Rewards</h4>
      {sections.map(s => (
        <div key={s.title} className="space-y-1.5">
          {sections.length > 1 && <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{s.title}</p>}
          <Chips chips={s.chips} />
        </div>
      ))}
    </div>
  )
}

const RARITY_BY_LEVEL = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal']

/**
 * Rewards added up (the back of the Puzzle board and of the Progression levels): miners' total power and
 * bonus, coins per currency, items per name in one row of chips; then each miner with its rarity.
 */
export function RewardsBreakdown({ tiles: board }: { tiles: BoardTile[] }) {
  const miners = board.filter(t => t.miner).sort((a, b) => b.miner!.power - a.miner!.power)   // strongest first
  const power = miners.reduce((a, t) => a + t.miner!.power, 0)
  const bonus = miners.reduce((a, t) => a + t.miner!.bonus, 0)
  const coins = new Map<string, { amount: number; icon?: string }>()
  const items = new Map<string, { count: number; image: string | null }>()
  for (const t of board) {
    if (t.miner) continue
    if (t.type === 'money') {
      const m = t.label.match(/^([\d.,]+)\s*(\w+)/)
      if (!m) continue
      const cur = m[2].toUpperCase(), c = coins.get(cur) ?? { amount: 0, icon: coinIcon(cur) ?? undefined }
      c.amount += Number(m[1].replace(/,/g, '')); coins.set(cur, c)
    } else {
      const m = t.label.match(/^(.*?)\s*x([\d,]+)$/i)
      const name = (m ? m[1] : t.label).trim(), n = m ? Number(m[2].replace(/,/g, '')) : 1
      const it = items.get(name) ?? { count: 0, image: t.image }
      it.count += n; items.set(name, it)
    }
  }
  const pct = (x: number) => `${x.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`
  // similar rewards side by side: coins first (RLT, RST, then the rest A–Z); then items grouped by what they are,
  // with a rarity word ("Common Wire", "Rare Wire") ignored for the group and used for the order inside it
  const RAR = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy']
  const COIN_FIRST = ['RLT', 'RST']
  const coinList = [...coins].sort(([a], [b]) => {
    const ia = COIN_FIRST.indexOf(a), ib = COIN_FIRST.indexOf(b)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b)
  })
  const groupOf = (name: string) => {
    const words = name.toLowerCase().split(/\s+/)
    const rank = words.findIndex(w => RAR.includes(w)) >= 0 ? RAR.indexOf(words.find(w => RAR.includes(w))!) : -1
    const base = words.filter(w => !RAR.includes(w)).join(' ').replace(/s$/, '')
    return { base, rank }
  }
  const itemList = [...items].sort(([a], [b]) => {
    const ga = groupOf(a), gb = groupOf(b)
    return ga.base.localeCompare(gb.base) || ga.rank - gb.rank || a.localeCompare(b)
  })
  // miners by name (first seen = strongest, since they're sorted)
  const kinds = [...miners.reduce((m, t) => m.set(t.label, [...(m.get(t.label) ?? []), t]), new Map<string, BoardTile[]>())]
  return (
    <div className="space-y-3 text-sm">
      {/* all the totals in one row */}
      <div className="flex flex-wrap gap-1.5">
        {coinList.map(([cur, c]) => <Total key={cur} value={c.amount.toLocaleString()} label={cur} icon={c.icon} />)}
        {itemList.map(([name, it]) => <Total key={name} value={`×${it.count.toLocaleString()}`} label={it.count > 1 && !/s$/i.test(name) ? `${name}s` : name} icon={it.image ?? undefined} />)}
      </div>
      {miners.length > 0 && (
        // the miners' total ("18 miners · 93.890 Eh/s | 312%"), then one column per miner, its rarities from strongest to weakest
        <p className="pt-1 text-sm tabular-nums [&>b]:whitespace-nowrap">
          <b className="text-white">{miners.length}</b> <span className="text-slate-300">miner{miners.length === 1 ? '' : 's'} ·</span>{' '}
          <b className="text-white">{formatHashrate(power)}</b> <span className="text-slate-300">|</span> <b className="text-cyan-300">{pct(bonus)}</b>
        </p>
      )}
      {miners.length > 0 && (
        // up to 3 columns, fewer when the panel is narrow (each wide enough for the picture, name and stats)
        <div className="grid items-start gap-1.5" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(max(210px, calc((100% - ${(Math.min(kinds.length, 3) - 1) * 6}px) / ${Math.min(kinds.length, 3)})), 1fr))` }}>
          {kinds.map(([name, list]) => (
            <ul key={name} className="divide-y divide-white/10 rounded-lg bg-black/30">
              {list.map(t => (
                <li key={t.id} className="flex items-center gap-3 px-3 py-2">
                  {/* the rarity sits on the miner's own top-left corner */}
                  <span className="relative inline-block shrink-0">
                    {t.image && <img src={rcImg(t.image)} alt="" loading="lazy" className="h-14 max-w-[120px] object-contain" style={{ imageRendering: 'pixelated' }} />}
                    <RarityCorner rarity={RARITY_BY_LEVEL[t.miner!.level] ?? 'common'} />
                  </span>
                  <span className="min-w-0 leading-tight">
                    <span className={`block text-sm font-semibold truncate ${t.cells === 2 ? 'text-yellow-200' : 'text-white'}`}>{t.label}</span>
                    <span className="block text-xs font-semibold tabular-nums text-slate-200 whitespace-nowrap">
                      {formatHashrate(t.miner!.power)} | <span className="text-cyan-300">{pct(t.miner!.bonus)}</span>
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}
    </div>
  )
}

function Total({ before, label, value, icon, cls = 'text-white' }: { before?: string; label: string; value: string; icon?: string; cls?: string }) {
  return (
    // one line: "600 RST", "×5 Repair Kits", "72.522 Eh/s power"
    // grows to share the row, but never wider than the panel: a long name wraps instead of running out of it
    <div className="flex min-w-0 max-w-full flex-auto items-center justify-center gap-2 rounded-lg bg-black/30 px-3 py-2">
      {icon && <img src={icon} alt="" className="h-9 w-9 object-contain shrink-0" loading="lazy" />}
      <p className="min-w-0 text-sm">
        {before && <span className="text-slate-300">{before} </span>}<span className={`font-bold tabular-nums ${cls}`}>{value}</span> <span className="text-slate-300">{label}</span>
      </p>
    </div>
  )
}
