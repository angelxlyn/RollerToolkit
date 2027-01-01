import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Search, X, ExternalLink, ChevronDown, ChevronUp, Filter, ArrowUpDown, Check, Eraser, Merge } from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { Badge } from '../../components/ui/Badge'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { RarityIcon, RARITY_LABEL } from '../../components/RarityIcon'
import { Pager } from '../../components/Pager'
import { useMiners } from '../../hooks/useMiners'
import { useSets } from '../../hooks/useSets'
import { RC, formatHashrate, inSet } from '../../lib/utils'
import type { Miner } from '../../types'
import sellableIcon from '../../assets/icons/sellable.svg'
import unsellableIcon from '../../assets/icons/unsellable.svg'
import setIcon from '../../assets/icons/miner_set.png'
import { useAppTarget, sendToApp } from '../../lib/appTarget'
import { useOptionalWindowManager } from '../../desktop/windowStore'

/**
 * Miner Collection: every miner with its description and each rarity's power and bonus.
 * 48 miners are drawn at a time. Under the last row, "Load more" adds the next 48 and the page
 * numbers jump to a page of 48. Cards have a fixed width, so the columns follow the window size.
 * Checkbox filters: none or all checked means no filtering on that group.
 */

const RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const
type RarityKey = typeof RARITY_KEYS[number]
const PAGE = 48
const CARD_WIDTH = 220
const LS_KEY = 'rollertoolkit_miner_collection'

type SortKey = 'newest' | 'oldest' | 'power-desc' | 'power-asc' | 'bonus-desc' | 'bonus-asc'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'newest', label: 'Newest' },
  { key: 'oldest', label: 'Oldest' },
  { key: 'power-desc', label: 'Power: High to Low' },
  { key: 'power-asc', label: 'Power: Low to High' },
  { key: 'bonus-desc', label: 'Bonus: High to Low' },
  { key: 'bonus-asc', label: 'Bonus: Low to High' },
]

interface Prefs { sort: SortKey; searchNames: boolean; searchDesc: boolean; powerUnit: number }
const DEFAULT_PREFS: Prefs = { sort: 'newest', searchNames: false, searchDesc: false, powerUnit: 1e6 }
function loadPrefs(): Prefs {
  try { return { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(LS_KEY) ?? '{}') } } catch { return DEFAULT_PREFS }
}
const POWER_UNITS = [{ label: 'Gh/s', mult: 1 }, { label: 'Th/s', mult: 1e3 }, { label: 'Ph/s', mult: 1e6 }, { label: 'Eh/s', mult: 1e9 }]
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null }

const raritiesOf = (m: Miner) => RARITY_KEYS.filter(r => m[r]?.power != null)
const hasMerges = (m: Miner) => raritiesOf(m).some(r => r !== 'common') || Object.keys(m.recipes ?? {}).length > 0

function SellableIcon({ sellable, size = 18 }: { sellable: boolean; size?: number }) {
  const [failed, setFailed] = useState(false)
  const label = sellable ? 'Sellable' : 'Not sellable'
  // if the icon can't be shown on someone's device, show the words instead
  if (failed) return <span className={`text-[11px] leading-none ${sellable ? 'text-green-400' : 'text-red-400'}`}>{label}</span>
  return <img src={sellable ? sellableIcon : unsellableIcon} alt={label} title={label} width={size} height={size} className="shrink-0" onError={() => setFailed(true)} />
}

/* ── one miner ─────────────────────────────── */

function MinerCard({ miner, setName, firstRarity }: { miner: Miner; setName: string | null; firstRarity?: RarityKey }) {
  const rarities = raritiesOf(miner)
  const [expanded, setExpanded] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [selected, setSelected] = useState<RarityKey>(firstRarity ?? rarities[0] ?? 'common')
  useEffect(() => { if (firstRarity) setSelected(firstRarity) }, [firstRarity])
  const data = miner[selected]
  const cardRef = useRef<HTMLDivElement>(null)
  // a miner with merge recipes: a button that opens its merges (Merges → Miners on this miner, up to the rarity chosen here)
  const wm = useOptionalWindowManager()
  const canMerge = !!wm && Object.keys(miner.recipes ?? {}).length > 0
  useEffect(() => {
    if (!expanded) return
    const close = (e: MouseEvent) => { if (!cardRef.current?.contains(e.target as Node)) setExpanded(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setExpanded(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [expanded])

  const image = !imgError
    ? <img src={RC.minerImage(miner.id)} alt={miner.name} loading="lazy" onError={() => setImgError(true)}
      className="h-32 w-32 object-contain" style={{ imageRendering: 'pixelated' }} />
    : <span className="text-5xl">⛏️</span>

  const rarityPicker = (
    <div className="flex flex-wrap items-center gap-1.5 min-h-[18px]">
      {rarities.map(r => (
        <button key={r} type="button" onClick={() => setSelected(r)} title={RARITY_LABEL[r]} aria-pressed={selected === r}
          className={`transition ${selected === r ? '' : 'opacity-60 hover:opacity-100'}`}>
          <RarityIcon rarity={r} size={selected === r ? 18 : 14} />
        </button>
      ))}
      <span className="ml-auto flex items-center gap-2">
        {canMerge && (
          <button type="button" onClick={() => { sendToApp('merge', { minerId: miner.id, rarity: selected }); wm!.open('merge') }}
            title={`Merges up to ${RARITY_LABEL[selected]} ${miner.name}`} aria-label="Open its merges"
            className="text-slate-400 hover:text-purple-400"><Merge className="h-4 w-4" /></button>
        )}
        {data?.market_id && (
          <a href={RC.minerMarket(data.market_id)} target="_blank" rel="noopener noreferrer"
            title={`${RARITY_LABEL[selected]} ${miner.name} on the marketplace`} aria-label="Open on the marketplace"
            className="text-slate-400 hover:text-purple-400"><ExternalLink className="h-4 w-4" /></a>
        )}
      </span>
    </div>
  )

  // the miner's set, shown next to the sellable icon (cut off before the cells badge; hover for the full name)
  // only for the rarities in the set (some sets include just the Legendary and Unreal versions)
  const setChip = setName && inSet(miner, selected) && (
    <span className="inline-flex items-center gap-1 min-w-0 text-xs text-purple-300" title={`Set: ${setName}`}>
      <img src={setIcon} alt="Set" className="h-3.5 w-auto shrink-0" style={{ imageRendering: 'pixelated' }} />
      <span className="truncate">{setName}</span>
    </span>
  )

  return (
    <div ref={cardRef} data-miner-card className={`relative bg-tint-1a1328 border border-slate-700/50 rounded-xl hover:border-slate-600 transition flex flex-col ${expanded ? 'z-20' : ''}`}>
      <div className="relative px-1 pt-5 pb-1 flex items-center justify-center bg-slate-800/30 rounded-t-xl border-b border-slate-700/50">
        {image}
        {/* one row, so the sellable icon, the set and the cells badge share a centre line */}
        <div className="absolute top-2 left-2 right-2 h-5 flex items-center gap-2">
          <SellableIcon sellable={miner.sellable} />
          <span className="flex-1 min-w-0 flex items-center">{setChip}</span>
          <Badge variant="default" size="sm" className="shrink-0 leading-none">{miner.cell} cell{miner.cell > 1 ? 's' : ''}</Badge>
        </div>
      </div>
      <div className="px-3 pt-2 pb-3 flex-1 flex flex-col gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 min-w-0 font-display font-semibold text-white text-base leading-tight truncate" title={miner.name}>{miner.name}</h3>
            {rarities.length > 1 && (
              <div className="relative shrink-0">
                <button type="button" onClick={() => setExpanded(e => !e)} aria-expanded={expanded} title="Power and bonus of every rarity"
                  className={`flex items-center gap-0.5 text-xs transition ${expanded ? 'text-white' : 'text-slate-400 hover:text-white'}`}>
                  Rarities{expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>
                {expanded && <RarityOverlay miner={miner} className="right-0 w-max" />}
              </div>
            )}
          </div>
          {miner.description && <Description text={miner.description} />}
        </div>
        {rarityPicker}
        {data?.power != null && (
          <div className="flex items-center justify-between gap-2"><span className="text-[13px] text-slate-400">Power</span><span className="text-[13px] font-mono text-white">{formatHashrate(data.power)}</span></div>
        )}
        {data?.bonus != null && data.bonus > 0 && (
          <div className="flex items-center justify-between gap-2"><span className="text-[13px] text-slate-400">Bonus</span><span className="text-[13px] font-mono text-purple-400">+{data.bonus}%</span></div>
        )}
      </div>
    </div>
  )
}

/** a miner's description: 2 lines. When it doesn't fit, it's cut after the last word that fits and
 *  ends in a purple "…" (right after that word) that opens the rest; clicking outside the card closes it. */
function Description({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [open, setOpen] = useState(false)
  const [cutAt, setCutAt] = useState<number | null>(null)   // null = the whole text fits

  // find how much of the text fits in 2 lines with "…" after it (measured on an invisible copy)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const probe = el.cloneNode() as HTMLParagraphElement
      Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', left: '0', top: '0', width: `${el.clientWidth}px`, maxHeight: 'none' })
      el.parentElement!.appendChild(probe)
      const max = parseFloat(getComputedStyle(probe).lineHeight) * 2 + 1
      // measure with the same bold "…" that's drawn (it's wider than a plain one)
      const fits = (t: string, dots = false) => {
        probe.textContent = t
        if (dots) { const b = document.createElement('b'); b.textContent = '…'; probe.appendChild(b) }
        return probe.scrollHeight <= max
      }
      let result: number | null = null
      if (!fits(text)) {
        const words = text.split(' ')
        let lo = 0, hi = words.length - 1
        while (lo < hi) {   // the most words that still fit with "…"
          const mid = Math.ceil((lo + hi) / 2)
          if (fits(words.slice(0, mid).join(' '), true)) lo = mid; else hi = mid - 1
        }
        result = words.slice(0, lo).join(' ').length
      }
      probe.remove()
      setCutAt(result)
    }
    measure()
    let w = el.clientWidth
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; measure() } })
    ro.observe(el)
    return () => ro.disconnect()
  }, [text])

  useEffect(() => {
    if (!open) return
    // on "click", not "mousedown": the click has to land first (on a Marketplace link, another card's
    // dropdown...) before this card shrinks and moves everything below it
    // Listen only after the click that opened it is over: the "…" it hit is gone by then, so that
    // same click would otherwise count as "outside" and close it straight away.
    const card = ref.current?.closest('[data-miner-card]')
    const close = (e: MouseEvent) => {
      const t = e.target as Node
      if (t.isConnected && !card?.contains(t)) setOpen(false)
    }
    const id = setTimeout(() => document.addEventListener('click', close))
    return () => { clearTimeout(id); document.removeEventListener('click', close) }
  }, [open])

  // backup: if the drawn text still spills onto a 3rd line, drop one more word
  useEffect(() => {
    const el = ref.current
    if (!el || cutAt == null || open) return
    const max = parseFloat(getComputedStyle(el).lineHeight) * 2 + 1
    if (el.scrollHeight > max && cutAt > 0) setCutAt(Math.max(0, text.lastIndexOf(' ', cutAt - 1)))
  }, [cutAt, open, text])

  const short = cutAt != null && !open
  return (
    <div className="relative mt-1">
      <p ref={ref} className="text-[13px] leading-snug text-slate-400">
        {short ? text.slice(0, cutAt).replace(/[\s,.;:–-]+$/, '') : text}
        {short && (
          <button type="button" onClick={() => setOpen(true)} title="Show the full description" aria-label="Show the full description"
            className="font-bold text-purple-400 hover:text-purple-300">…</button>
        )}
      </p>
    </div>
  )
}

/** "Rarities" opens just below its button, over whatever is underneath */
function RarityOverlay({ miner, className }: { miner: Miner; className?: string }) {
  return (
    <div className={`absolute top-full mt-1 z-30 rounded-xl border border-slate-600 bg-tint-1a1328 shadow-2xl shadow-black/60 p-3 ${className ?? ''}`}>
      <RarityTable miner={miner} />
    </div>
  )
}

function RarityTable({ miner }: { miner: Miner }) {
  return (
    <table className="text-xs">
      <thead><tr className="text-slate-500 border-b border-slate-700/50">
        <th className="pb-1"></th><th className="text-right pb-1 pl-3">Power</th><th className="text-right pb-1 pl-4">Bonus</th>
      </tr></thead>
      <tbody>
        {raritiesOf(miner).map(r => {
          const d = miner[r]
          return (
            <tr key={r} className="border-b border-slate-700/20">
              <td className="py-1">
                {d.market_id ? (
                  <a href={RC.minerMarket(d.market_id)} target="_blank" rel="noopener noreferrer" title={`${RARITY_LABEL[r]} on the marketplace`}
                    className="relative inline-block pr-1.5 pt-1 group">
                    <RarityIcon rarity={r} size={15} className="group-hover:brightness-125" />
                    <ExternalLink className="absolute top-0 right-0 h-2.5 w-2.5 text-slate-300 group-hover:text-purple-300" strokeWidth={2.5} />
                  </a>
                ) : <span className="inline-block pr-1.5 pt-1"><RarityIcon rarity={r} size={15} /></span>}
              </td>
              <td className="py-1 pl-3 text-right font-mono text-slate-200 whitespace-nowrap">{d.power != null ? formatHashrate(d.power) : '—'}</td>
              <td className="py-1 pl-4 text-right font-mono text-purple-400 whitespace-nowrap">{d.bonus != null && d.bonus > 0 ? `+${d.bonus}%` : '—'}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/* ── page numbers ──────────────────────────── */

/* ── a checkbox ────────────────────────────── */

function CheckPill({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={onClick} title={title}
      className={`inline-flex items-center gap-1 text-xs transition ${on ? 'text-white' : 'text-slate-400 hover:text-white'}`}>
      <span className={`grid place-items-center h-3.5 w-3.5 rounded-[4px] border ${on ? 'bg-purple-500 border-purple-400' : 'border-slate-500'}`}>
        {on && <Check className="h-2.5 w-2.5 text-white" strokeWidth={3} />}
      </span>
      {children}
    </button>
  )
}

function toggled<T>(set: Set<T>, v: T) { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n }

/* ── sets dropdown ─────────────────────────── */

function SetsDropdown({
  options,
  value,
  onChange,
}: {
  options: { id: string; name: string }[]
  value: string
  onChange: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const selectedLabel =
    !value
      ? 'Default'
      : value === '__all__'
      ? 'All Sets'
      : options.find(o => o.id === value)?.name ?? value

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        title="Filter by set"
        className="h-7 inline-flex items-center justify-between gap-1.5 bg-tint-0f0b17 border border-slate-700 rounded-lg text-xs text-white px-2 py-1 focus:outline-none focus:border-purple-500 min-w-[120px] max-w-[180px] hover:border-slate-600 transition"
      >
        <span className="truncate">{selectedLabel}</span>
        <ChevronDown className={`h-3 w-3 text-slate-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="absolute top-full left-0 mt-1 z-40 w-48 max-h-[160px] overflow-y-auto rounded-lg border border-slate-700 bg-tint-1a1328 shadow-2xl shadow-black/80 py-1">
          <button
            type="button"
            onClick={() => { onChange(''); setOpen(false) }}
            className={`w-full text-left px-2.5 py-1.5 text-xs transition flex items-center justify-between ${
              !value ? 'text-purple-300 bg-purple-500/20 font-semibold' : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="truncate">Default</span>
            {!value && <Check className="h-3 w-3 text-purple-400 shrink-0" />}
          </button>
          <button
            type="button"
            onClick={() => { onChange('__all__'); setOpen(false) }}
            className={`w-full text-left px-2.5 py-1.5 text-xs transition flex items-center justify-between ${
              value === '__all__' ? 'text-purple-300 bg-purple-500/20 font-semibold' : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <span className="truncate">All Sets</span>
            {value === '__all__' && <Check className="h-3 w-3 text-purple-400 shrink-0" />}
          </button>
          {options.map(s => {
            const isSelected = value === s.id
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => { onChange(s.id); setOpen(false) }}
                title={s.name}
                className={`w-full text-left px-2.5 py-1.5 text-xs transition flex items-center justify-between ${
                  isSelected ? 'text-purple-300 bg-purple-500/20 font-semibold' : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <span className="truncate">{s.name}</span>
                {isSelected && <Check className="h-3 w-3 text-purple-400 shrink-0" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

/* ── the app ───────────────────────────────── */

export default function MinerCollection() {
  const { miners, loading, error, refetch } = useMiners()
  const { sets } = useSets()
  const setNames = useMemo(() => new Map(sets.map(s => [s.id, s.name])), [sets])

  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs(p => {
    const next = { ...p, [k]: v }
    try { localStorage.setItem(LS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const { sort, searchNames, searchDesc, powerUnit } = prefs

  const [query, setQuery] = useState('')
  const [cells, setCells] = useState<Set<number>>(new Set())
  const [sellable, setSellable] = useState<Set<boolean>>(new Set())
  const [merges, setMerges] = useState<Set<boolean>>(new Set())
  const [rarities, setRarities] = useState<Set<RarityKey>>(new Set())
  const [filterSet, setFilterSet] = useState('')
  const [powerMin, setPowerMin] = useState(''); const [powerMax, setPowerMax] = useState('')
  const [bonusMin, setBonusMin] = useState(''); const [bonusMax, setBonusMax] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const filterRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!showFilters) return
    const close = (e: MouseEvent) => { if (!filterRef.current?.contains(e.target as Node)) setShowFilters(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowFilters(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [showFilters])
  // the filters panel stays inside the window: no wider than it, under the button's right edge where it fits,
  // otherwise moved over so it starts at the window's left edge
  const [filterBox, setFilterBox] = useState<{ left: number; width: number } | null>(null)
  useLayoutEffect(() => {
    if (!showFilters) { setFilterBox(null); return }
    const place = () => {
      const root = top.current?.getBoundingClientRect(), btn = filterRef.current?.getBoundingClientRect()
      if (!root || !btn) return
      const width = Math.min(620, root.width)
      const left = Math.max(root.left, Math.min(btn.right - width, root.right - width))
      setFilterBox({ left: left - btn.left, width })
    }
    place()
    const ro = new ResizeObserver(place)
    if (top.current) ro.observe(top.current)
    return () => ro.disconnect()
  }, [showFilters])
  const [range, setRange] = useState({ start: 0, end: PAGE })   // which miners are on screen
  // "more" after Load more is clicked, "pages" after a page number; until then both are offered
  const [paging, setPaging] = useState<'' | 'more' | 'pages'>('')
  const top = useRef<HTMLDivElement>(null)

  const setOptions = useMemo(() => [...new Set(miners.map(m => m.set_id).filter(Boolean) as string[])]
    .map(id => ({ id, name: setNames.get(id) ?? id })).sort((a, b) => a.name.localeCompare(b.name)), [miners, setNames])

  const pMin = num(powerMin), pMax = num(powerMax), bMin = num(bonusMin), bMax = num(bonusMax)
  // the highest bonus any miner has; a bonus typed above it becomes it
  const topBonus = useMemo(() => Math.max(0, ...miners.flatMap(m => RARITY_KEYS.map(r => m[r]?.bonus ?? 0))), [miners])
  const clampBonus = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > topBonus ? String(topBonus) : v }
  const rangeActive = pMin != null || pMax != null || bMin != null || bMax != null
  const rarityActive = rarities.size > 0 && rarities.size < RARITY_KEYS.length

  /** The rarity a miner is matched, shown and sorted by: the first of its rarities (lowest first) that passes
   *  the rarity checkboxes and the power/bonus ranges. With no such filters that's simply its lowest rarity. */
  const passes = useMemo(() => {
    const lo = pMin != null ? pMin * powerUnit : -Infinity, hi = pMax != null ? pMax * powerUnit : Infinity
    const blo = bMin ?? -Infinity, bhi = bMax ?? Infinity
    return (m: Miner, r: RarityKey) => {
      if (rarityActive && !rarities.has(r)) return false
      const d = m[r], b = d.bonus ?? 0
      return d.power! >= lo && d.power! <= hi && b >= blo && b <= bhi
    }
  }, [pMin, pMax, bMin, bMax, powerUnit, rarities, rarityActive])
  const matchRarity = useMemo(() => (m: Miner): RarityKey | undefined => raritiesOf(m).find(r => passes(m, r)), [passes])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const inNames = searchNames || !searchDesc, inDesc = searchDesc || !searchNames   // none or both = both
    const matches = (m: Miner) => !q || (inNames && m.name.toLowerCase().includes(q)) || (inDesc && (
      m.description.toLowerCase().includes(q) || (m.tags ?? []).some(t => t.toLowerCase().includes(q)) ||
      (m.set_id ? (setNames.get(m.set_id) ?? '').toLowerCase().includes(q) : false)))
    const list = miners.map((m, i) => ({ m, i, r: matchRarity(m) })).filter(({ m, r }) => r && matches(m) &&
      (cells.size === 0 || cells.has(m.cell)) &&
      (sellable.size !== 1 || sellable.has(!!m.sellable)) &&
      (merges.size !== 1 || merges.has(hasMerges(m))) &&
      (!filterSet || (filterSet === '__all__' ? !!m.set_id : m.set_id === filterSet)))

    // the miners arrive newest first
    if (sort === 'oldest') list.reverse()
    else if (sort !== 'newest') {
      const field = sort.startsWith('power') ? 'power' : 'bonus'
      const dir = sort.endsWith('desc') ? -1 : 1
      const value = (x: typeof list[number]) => { const v = x.r ? x.m[x.r]?.[field] : null; return v == null ? null : Number(v) }
      // miners without a value always go last; ties keep newest first
      list.sort((a, b) => {
        const va = value(a), vb = value(b)
        return va == null ? (vb == null ? a.i - b.i : 1) : vb == null ? -1 : (va - vb) * dir || a.i - b.i
      })
    }
    return list
  }, [miners, query, searchNames, searchDesc, cells, sellable, merges, filterSet, matchRarity, sort, setNames])

  // back to the start whenever the search, filters or order change
  useEffect(() => { setRange({ start: 0, end: PAGE }); setPaging('') }, [filtered])

  // opened from the taskbar search on one miner: its name in the search box, no filters (and names searched too).
  // Kept above the loading / error returns: a hook has to run on every render
  useAppTarget('miners', t => {
    setCells(new Set()); setSellable(new Set()); setMerges(new Set()); setRarities(new Set()); setFilterSet('')
    setPowerMin(''); setPowerMax(''); setBonusMin(''); setBonusMax('')
    if (searchDesc && !searchNames) setPref('searchDesc', false)
    setQuery(t.name)
  })

  if (loading) return <div className="flex justify-center py-24"><Spinner size="xl" label="Loading miners..." /></div>
  if (error) return <ErrorState title="Could not load the miners" message={error} onRetry={refetch} />

  const total = filtered.length
  // Basic = Common versions, Merge = merged versions (each Uncommon–Unreal and Legacy one counts),
  // of the miners shown, counting only the rarities that pass the rarity checkboxes and power/bonus ranges
  let basicCount = 0, mergeCount = 0
  for (const { m } of filtered) for (const r of raritiesOf(m)) if (passes(m, r)) { if (r === 'common') basicCount++; else mergeCount++ }
  const pages = Math.max(1, Math.ceil(total / PAGE))
  const end = Math.min(range.end, total)
  const visible = filtered.slice(range.start, end)
  const firstPage = Math.floor(range.start / PAGE) + 1, lastPage = Math.max(firstPage, Math.ceil(end / PAGE))
  const goPage = (p: number) => {
    const s = (Math.min(Math.max(1, p), pages) - 1) * PAGE
    setRange({ start: s, end: s + PAGE }); setPaging('pages')
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  const anyFilter = cells.size > 0 || sellable.size > 0 || merges.size > 0 || rarities.size > 0 || !!filterSet || rangeActive
  const clearFilters = () => {
    setCells(new Set()); setSellable(new Set()); setMerges(new Set()); setRarities(new Set()); setFilterSet('')
    setPowerMin(''); setPowerMax(''); setBonusMin(''); setBonusMax('')
  }
  const clear = () => { setQuery(''); clearFilters() }
  const inputCls = 'w-[4.5rem] bg-tint-0f0b17 border border-slate-700 rounded-lg text-xs text-white px-2 py-1 focus:outline-none focus:border-purple-500 placeholder:text-slate-600'
  const selectCls = 'bg-tint-0f0b17 border border-slate-700 rounded-lg text-xs text-white px-1.5 py-1 focus:outline-none focus:border-purple-500'
  const label = 'text-[11px] font-bold uppercase tracking-wider text-slate-400'
  const searchPlaceholder = searchNames && !searchDesc ? 'Search names...' : searchDesc && !searchNames ? 'Search descriptions...' : 'Search miners...'

  return (
    <div className="space-y-3" ref={top}>
      <div>{/* no box around the search row */}
        <div className="flex flex-wrap gap-2">
          {/* the search with the Basic / Merge counts beside it (they stay together on narrow screens) */}
          <div className="flex min-w-0 flex-1 basis-[300px] items-center gap-1.5">
          <div className="relative min-w-[110px] flex-1 sm:max-w-xs">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
            <input type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder={searchPlaceholder}
              className="h-9 w-full bg-tint-0f0b17 border border-slate-700 rounded-lg text-[13px] text-white pl-8 pr-8 focus:outline-none focus:border-purple-500 placeholder:text-slate-500" />
            {query && <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>}
          </div>
            <span className="h-9 px-2.5 flex items-center gap-1.5 rounded-lg border border-slate-700 bg-tint-0f0b17 text-[13px] text-slate-400 whitespace-nowrap" title="Common versions of the miners shown">
              Basic <b className="text-white font-semibold">{basicCount.toLocaleString()}</b>
            </span>
            <span className="h-9 px-2.5 flex items-center gap-1.5 rounded-lg border border-slate-700 bg-tint-0f0b17 text-[13px] text-slate-400 whitespace-nowrap" title="Merged versions of the miners shown (one per rarity)">
              Merge <b className="text-white font-semibold">{mergeCount.toLocaleString()}</b>
            </span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <label className="relative flex items-center">
              <ArrowUpDown className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <select value={sort} onChange={e => setPref('sort', e.target.value as SortKey)} title="Sort"
                className="h-9 bg-tint-0f0b17 border border-slate-700 rounded-lg text-[13px] text-white pl-8 pr-2 focus:outline-none focus:border-purple-500">
                {SORTS.map(s => <option key={s.key} value={s.key} className="bg-tint-1a1328">{s.label}</option>)}
              </select>
            </label>
            {/* filters open as a dropdown under the button (like Hamsters); a click outside closes it */}
            <div ref={filterRef} className="relative">
              <button type="button" onClick={() => setShowFilters(s => !s)} title="Filters" aria-label="Filters" aria-expanded={showFilters}
                className={`relative h-9 w-9 grid place-items-center rounded-lg border transition ${showFilters || anyFilter ? 'bg-slate-700 border-slate-600 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
                <Filter className="h-4 w-4" />
                {anyFilter && <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-purple-400" />}
              </button>
              {showFilters && (
                <div style={filterBox ? { left: filterBox.left, width: filterBox.width } : { right: 0, width: 'min(620px, calc(100vw - 3rem))' }}
                  className="absolute top-full z-30 mt-2 rounded-xl border border-slate-700 bg-tint-1a1328 p-4 shadow-2xl shadow-black/60">
                  <div className="flex flex-wrap items-start gap-x-8 gap-y-4 pr-6">
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Search in</span>
                    <div className="flex items-center gap-3.5 h-7 whitespace-nowrap">
                      <CheckPill on={searchNames} onClick={() => setPref('searchNames', !searchNames)}>Names</CheckPill>
                      <CheckPill on={searchDesc} onClick={() => setPref('searchDesc', !searchDesc)}>Description</CheckPill>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Cells</span>
                    <div className="flex items-center gap-3.5 h-7 whitespace-nowrap">
                      {[1, 2].map(c => <CheckPill key={c} on={cells.has(c)} onClick={() => setCells(s => toggled(s, c))}>{c}</CheckPill>)}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Sellable</span>
                    <div className="flex items-center gap-3.5 h-7 whitespace-nowrap">
                      <CheckPill on={sellable.has(true)} onClick={() => setSellable(s => toggled(s, true))} title="Sellable"><SellableIcon sellable size={16} /></CheckPill>
                      <CheckPill on={sellable.has(false)} onClick={() => setSellable(s => toggled(s, false))} title="Not sellable"><SellableIcon sellable={false} size={16} /></CheckPill>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Merges</span>
                    <div className="flex items-center gap-3.5 h-7 whitespace-nowrap">
                      <CheckPill on={merges.has(true)} onClick={() => setMerges(s => toggled(s, true))} title="Miners with merges">Has</CheckPill>
                      <CheckPill on={merges.has(false)} onClick={() => setMerges(s => toggled(s, false))} title="Miners without merges">None</CheckPill>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Sets</span>
                    <div className="flex items-center gap-3.5 h-7 whitespace-nowrap">
                      <SetsDropdown options={setOptions} value={filterSet} onChange={setFilterSet} />
                    </div>
                  </div>
                  <div className="flex min-w-0 max-w-full flex-col gap-1.5">
                    <span className={label}>Rarity</span>
                    {/* wraps onto a second line in a narrow window */}
                    <div className="flex min-h-7 flex-wrap items-center gap-x-3.5 gap-y-1.5">
                      {RARITY_KEYS.map(r => (
                        <CheckPill key={r} on={rarities.has(r)} onClick={() => setRarities(s => toggled(s, r))} title={RARITY_LABEL[r]}>
                          <RarityIcon rarity={r} size={14} />
                        </CheckPill>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Power</span>
                    {/* the same width as the Bonus boxes, so the unit fits beside them in a narrow window */}
                    <div className="flex items-center gap-1.5 h-7 whitespace-nowrap">
                      <input type="number" min={0} step="any" inputMode="decimal" value={powerMin} onChange={e => setPowerMin(e.target.value)} placeholder="Min" className={inputCls} />
                      <span className="text-slate-500 text-xs">to</span>
                      <input type="number" min={0} step="any" inputMode="decimal" value={powerMax} onChange={e => setPowerMax(e.target.value)} placeholder="Max" className={inputCls} />
                      <select value={powerUnit} onChange={e => setPref('powerUnit', Number(e.target.value))} className={selectCls}>
                        {POWER_UNITS.map(u => <option key={u.label} value={u.mult} className="bg-tint-1a1328">{u.label}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <span className={label}>Bonus (%)</span>
                    <div className="flex items-center gap-1.5 h-7 whitespace-nowrap">
                      <input type="number" min={0} step="any" inputMode="decimal" max={topBonus} value={bonusMin} onChange={e => setBonusMin(clampBonus(e.target.value))} placeholder="Min" className={inputCls} title={`Up to ${topBonus}%`} />
                      <span className="text-slate-500 text-xs">to</span>
                      <input type="number" min={0} step="any" inputMode="decimal" max={topBonus} value={bonusMax} onChange={e => setBonusMax(clampBonus(e.target.value))} placeholder="Max" className={inputCls} title={`Up to ${topBonus}%`} />
                    </div>
                  </div>

                  </div>
                  {/* clear all: an eraser in the top-right corner, only while some filter is on */}
                  {anyFilter && (
                    <button type="button" onClick={clearFilters} title="Clear all filters" aria-label="Clear all filters"
                      className="absolute right-2 top-2 p-1.5 text-slate-400 transition hover:text-red-300">
                      <Eraser className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

      </div>


      {total === 0 ? (
        <Card>
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <Search className="h-12 w-12 text-slate-600" />
            <p className="text-slate-400">No miners match your search.</p>
            <Button variant="ghost" size="sm" onClick={clear}>Clear search</Button>
          </div>
        </Card>
      ) : (
        <>
          <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${CARD_WIDTH}px, 1fr))` }}>
            {visible.map(({ m, r }) => (
              <MinerCard key={m.id} miner={m} firstRarity={rarityActive || rangeActive ? r : undefined}
                setName={m.set_id ? setNames.get(m.set_id) ?? null : null} />
            ))}
          </div>

          {/* under the last row: load the next 50, or jump to a page */}
          <div className="flex flex-col items-center gap-3 pt-2 pb-4">
            <span className="text-xs text-slate-500">Showing {(range.start + 1).toLocaleString()}–{end.toLocaleString()} of {total.toLocaleString()}</span>
            {end < total && paging !== 'pages' && (
              <Button variant="secondary" size="sm" onClick={() => { setRange(r => ({ ...r, end: r.end + PAGE })); setPaging('more') }}>Load more</Button>
            )}
            {pages > 1 && paging !== 'more' && <Pager first={firstPage} last={lastPage} pages={pages} onPage={goPage} />}
          </div>
        </>
      )}
    </div>
  )
}
