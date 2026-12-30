import { useEffect, useMemo, useRef, useState } from 'react'
import { useElementWidth } from '../../hooks/useElementWidth'
import { Search, Filter, ArrowUpDown, Check, X, Plus, Minus, ChevronLeft, ChevronRight, PencilLine, RotateCcw } from 'lucide-react'
import { RarityIcon, RarityCorner } from '../../components/RarityIcon'
import { addedTime } from '../../lib/addedOrder'
import sellableIcon from '../../assets/icons/sellable.svg'
import unsellableIcon from '../../assets/icons/unsellable.svg'
import { cn, RC, formatHashrate } from '../../lib/utils'
import { LEVEL_NAMES, type OwnedMiner, type RoomRack, type DbRack, type RoomDrag } from './optimizer'
import { setDragPicture, roomWidthOf, shownRect, unionRect } from './dragPicture'
import type { Miner } from '../../types'

/**
 * The inventory under the room, laid out like RollerCoin's: Racks / Miners tabs, a search box (behind the
 * search icon), filters (cells, power and bonus ranges) and the Miner Collection's sorting, then a grid of
 * cards with how many you have. In edit mode a card adds the item to the room; "All items" lists the database.
 */

type SortKey = 'newest' | 'oldest' | 'power-desc' | 'power-asc' | 'bonus-desc' | 'bonus-asc'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'newest', label: 'Newest' }, { key: 'oldest', label: 'Oldest' },
  { key: 'power-desc', label: 'Power: High to Low' }, { key: 'power-asc', label: 'Power: Low to High' },
  { key: 'bonus-desc', label: 'Bonus: High to Low' }, { key: 'bonus-asc', label: 'Bonus: Low to High' },
]
const POWER_UNITS = [{ label: 'Gh/s', mult: 1 }, { label: 'Th/s', mult: 1e3 }, { label: 'Ph/s', mult: 1e6 }, { label: 'Eh/s', mult: 1e9 }]
const RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal'] as const
const CARD_W = 110, GAP = 6, MAX_PER_ROW = 6   // one row of cards: up to 6 (fewer in a narrow window), with prev / next arrows
const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null }
const toggled = <T,>(set: Set<T>, v: T) => { const n = new Set(set); if (n.has(v)) n.delete(v); else n.add(v); return n }

export interface Group<T> {
  key: string; first: T; count: number
  // inventory edits: your added copies, how many the paste had, whether one can be taken away
  added?: number; was?: number; canRemove?: boolean
}

/** "Page [ 3 ] of 309": type a page and press Enter (or leave the box) to go there */
function PageJump({ page, pages, onGo }: { page: number; pages: number; onGo: (p: number) => void }) {
  const [text, setText] = useState(String(page + 1))
  useEffect(() => { setText(String(page + 1)) }, [page])
  const go = () => {
    const n = Math.round(Number(text))
    if (Number.isFinite(n) && n >= 1) onGo(Math.min(pages, n) - 1)
    else setText(String(page + 1))
  }
  return (
    <label className="inline-flex items-center gap-1.5">
      Page
      <input value={text} inputMode="numeric" onChange={e => setText(e.target.value.replace(/[^\d]/g, ''))}
        onKeyDown={e => { if (e.key === 'Enter') { go(); (e.target as HTMLInputElement).blur() } }} onBlur={go} onFocus={e => e.target.select()}
        aria-label="Go to page"
        className="h-6 rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 text-center text-xs text-white focus:border-purple-500 focus:outline-none"
        style={{ width: `${Math.max(3, String(pages).length + 1.5)}ch` }} />
      of {pages}
    </label>
  )
}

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

function Pic({ urls, className }: { urls: string[]; className?: string }) {
  const [i, setI] = useState(0)
  if (i >= urls.length) return null
  return <img src={urls[i]} alt="" loading="lazy" draggable={false} onError={() => setI(n => n + 1)} className={cn('max-h-full max-w-full object-contain [image-rendering:pixelated]', className)} />
}

/** one card, like RollerCoin's inventory: picture, rarity (top-left), count (top-right), name and stats */
function Card({ pic, rarity, count, name, stats, onClick, active, children, clickTitle = 'Add to the room', edit, controls, onDrag, dragged }: {
  pic: React.ReactNode; rarity?: string | null; count?: number; name: string; stats: React.ReactNode
  onClick?: () => void; active: boolean; children?: React.ReactNode; clickTitle?: string
  /** while editing the room: drag the card onto a spot in the room (the click still adds it to the first free one) */
  onDrag?: { start: () => void; end: () => void; kind: 'miner' | 'rack' }
  /** it's the one being dragged now (lit, so you can see what you're carrying) */
  dragged?: boolean
  /** your inventory edits on this item: added copies and how many the paste had */
  edit?: { added?: number; was?: number }
  controls?: React.ReactNode
}) {
  const Tag = onClick && active ? 'button' : 'div'
  const was = edit?.was, changedCount = count != null && was != null && count !== was
  // a quick blink when tapped, so a tap shows (phones have no hover)
  const [blink, setBlink] = useState(0)
  const tap = onClick && (() => { setBlink(n => n + 1); onClick() })
  return (
    <Tag key={blink} {...(Tag === 'button' ? { type: 'button' as const, onClick: tap, title: onDrag ? `${clickTitle}, or drag it to a spot` : clickTitle } : {})}
      {...(onDrag && Tag === 'button' ? {
        draggable: true, 'data-touch-drag': '',
        onDragStart: (e: React.DragEvent<HTMLElement>) => {
          e.dataTransfer.setData('text/plain', name); e.dataTransfer.effectAllowed = 'copyMove'
          // the picture that follows the pointer: the item's picture, not the whole card
          // (with its rarity badge, where it sits on the picture's corner)
          const [img, ...badges] = [...e.currentTarget.querySelectorAll<HTMLImageElement>('[data-card-pic] img')]
          if (img) {
            const r = shownRect(img)
            const area = unionRect([r, ...badges.map(b => b.getBoundingClientRect())])
            const w = roomWidthOf(onDrag.kind, r)
            setDragPicture(e, area, [{ img }, ...badges.map(b => ({ img: b }))], null, w ? area.width * (w / r.width) : undefined)
          }
          onDrag.start()
        },
        onDragEnd: onDrag.end,
      } : {})}
      className={cn('group relative flex flex-col rounded-lg border-2 [-webkit-touch-callout:none] border-slate-700/80 bg-tint-1b1830 p-1 pt-2.5 text-center transition',
        Tag === 'button' && 'hover:border-purple-400/80 hover:bg-tint-241d3e', blink > 0 && 'animate-tap-blink', dragged && 'border-purple-400 bg-tint-241d3e opacity-70')}>

      {count != null && (count > 0 || changedCount) && (
        <span title={changedCount ? `Pasted: ${was} · now: ${count}` : undefined}
          className={cn('absolute right-0 top-0 min-w-[26px] rounded-bl-md rounded-tr-md px-1.5 py-0.5 text-sm font-bold text-white',
            !changedCount ? 'bg-slate-600' : count! > was! ? 'bg-emerald-600' : 'bg-red-600/80')}>{count}</span>
      )}
      {Tag === 'button' && <span className="absolute right-1 bottom-1 hidden rounded bg-purple-500 p-0.5 text-white group-hover:block"><Plus className="h-3 w-3" /></span>}
      {/* the rarity on the picture's own top-left corner, like the miners in the room */}
      <div data-card-pic className={cn('mx-auto flex h-16 w-full items-center justify-center', count === 0 && 'opacity-35 grayscale')}>
        <span className="relative flex h-full max-w-full items-center justify-center">{pic}{rarity && <RarityCorner rarity={rarity} size={12} />}</span>
      </div>
      {children}
      <div className="mt-1 rounded-md bg-tint-2a2742 px-1 py-1">
        <p className="truncate text-[12px] text-slate-200" title={name}>{name}</p>
        <p className="whitespace-nowrap text-[11px] font-bold leading-tight tabular-nums tracking-tight text-white">{stats}</p>
      </div>
      {controls}
    </Tag>
  )
}

export function RoomInventory({ editing, source, setSource, setNames, minerSet, rackSet, dbMinerSet, myMiners, myRacks, dbMiners, dbRacks, imageFor, onAddMiner, onAddDbMiner, onAddRack, onAddDbRack, emptyHint,
  editCount, onResetEdits, onStepMiner, onStepRack, onAddDbMinerToInv, onAddDbRackToInv, drag }: {
  editing: boolean
  source: 'mine' | 'all'; setSource: (s: 'mine' | 'all') => void
  myMiners: Group<OwnedMiner>[]       // in paste order (RollerCoin lists newest first)
  myRacks: Group<RoomRack>[]
  dbMiners: Miner[]; dbRacks: DbRack[]
  imageFor: (m: OwnedMiner) => string[]
  onAddMiner: (m: OwnedMiner) => void; onAddDbMiner: (d: Miner, level: number) => void
  onAddRack: (r: RoomRack) => void; onAddDbRack: (d: DbRack) => void
  emptyHint: { miners: string; racks: string }
  /** editing the inventory itself: ± on your cards, All items add to it; a new paste clears the edits */
  editCount: number; onResetEdits: () => void
  onStepMiner: (g: Group<OwnedMiner>, dir: 1 | -1) => void; onStepRack: (g: Group<RoomRack>, dir: 1 | -1) => void
  onAddDbMinerToInv: (d: Miner, level: number) => void; onAddDbRackToInv: (d: DbRack) => void
  /** dragging while editing the room: start / end a drag from here, and a miner or rack dragged out of the room
   *  (fromRoom) can be dropped here to take it off */
  drag?: { start: (d: RoomDrag) => void; end: () => void; fromRoom: boolean; dropHere: () => void; current: RoomDrag | null }
  /** sets, for the Set filter: every set's name, and the set (name) of an item or null */
  setNames: string[]
  minerSet: (m: OwnedMiner) => string | null; rackSet: (r: RoomRack) => string | null; dbMinerSet: (d: Miner, level?: number) => string | null
}) {
  const [tab, setTab] = useState<'racks' | 'miners'>('miners')
  const [invEditing, setInvEditing] = useState(false)
  // a short "Added …" after adding from All items (that list doesn't change, so say so)
  const [addedMsg, setAddedMsg] = useState<string | null>(null)
  const addedTimer = useRef<number>()
  const sayAdded = (name: string) => {
    setAddedMsg(`Added ${name}.`); window.clearTimeout(addedTimer.current)
    addedTimer.current = window.setTimeout(() => setAddedMsg(null), 2500)
  }
  // each tab keeps its own filters: a filter set on racks doesn't carry over to miners (and back)
  type Filters = { cells: Set<number>; rars: Set<number>; powerMin: string; powerMax: string; bonusMin: string; bonusMax: string; setF: string; sell: Set<'yes' | 'no'> }
  const emptyFilters = (): Filters => ({ cells: new Set(), rars: new Set(), powerMin: '', powerMax: '', bonusMin: '', bonusMax: '', setF: '', sell: new Set() })
  const saved = useRef<Record<'racks' | 'miners', Filters>>({ racks: emptyFilters(), miners: emptyFilters() })
  const [query, setQuery] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const filterPanelRef = useRef<HTMLDivElement>(null)
  const filterBtnRef = useRef<HTMLButtonElement>(null)
  // the overlay sits right under the filter button, across the toolbar's whole width
  const [filterAt, setFilterAt] = useState<{ top: number; left: number; width: number } | null>(null)
  useEffect(() => {
    if (!showFilters) return
    const place = () => {
      const b = filterBtnRef.current, bar = b?.offsetParent as HTMLElement | null
      if (!b || !bar) return
      // right under the button, as wide as the toolbar (the categories wrap whole, never split)
      setFilterAt({ top: b.offsetTop + b.offsetHeight + 8, left: 0, width: bar.clientWidth })
    }
    place()
    // the toolbar can re-wrap (searching, resizing): follow the button
    const ro = new ResizeObserver(place)
    const bar = filterBtnRef.current?.offsetParent
    if (bar) ro.observe(bar)
    return () => ro.disconnect()
  }, [showFilters])
  useEffect(() => {
    if (!showFilters) return
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (filterPanelRef.current?.contains(t) || filterBtnRef.current?.contains(t)) return
      setShowFilters(false)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowFilters(false) }
    document.addEventListener('mousedown', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('keydown', key) }
  }, [showFilters])
  const [cells, setCells] = useState<Set<number>>(new Set())
  const [rars, setRars] = useState<Set<number>>(new Set())   // rarity levels (0 = common)
  const [powerMin, setPowerMin] = useState(''), [powerMax, setPowerMax] = useState('')
  const [unit, setUnit] = useState(1e6)
  const [bonusMin, setBonusMin] = useState(''), [bonusMax, setBonusMax] = useState('')
  const [sort, setSort] = useState<SortKey>('newest')
  // '' any · 'in' part of a set · 'out' not in a set · or one set's name
  const [setF, setSetF] = useState('')
  const inSet = (name: string | null | undefined) => !setF || (setF === 'in' ? !!name : setF === 'out' ? !name : name === setF)
  // sellable on the marketplace (from the miner and rack databases); ticking both is the same as neither
  const [sell, setSell] = useState<Set<'yes' | 'no'>>(new Set())
  const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '')
  const minerSellable = useMemo(() => new Map(dbMiners.map(d => [norm(d.name), d.sellable])), [dbMiners]) // eslint-disable-line react-hooks/exhaustive-deps
  const rackSellable = useMemo(() => {
    const m = new Map<string, boolean | null | undefined>()
    for (const d of dbRacks) { m.set(norm(d.name), d.sellable); if (d.id) m.set(d.id, d.sellable) }
    return m
  }, [dbRacks]) // eslint-disable-line react-hooks/exhaustive-deps
  const inSell = (v: boolean | null | undefined) => sell.size !== 1 || (sell.has('yes') ? v === true : v === false)
  const [page, setPage] = useState(0)
  // how many cards fit in one row
  const rowRef = useRef<HTMLDivElement>(null)
  // the toolbar: one line from about 440 px, its parts shrinking to share what there is (the search first, then
  // the sort, then the switches get tighter); narrower than that it wraps
  const [barRef, barW] = useElementWidth<HTMLDivElement>()
  // while searching (typing, or with a search typed) in a tight bar, the switches drop to the next line so the
  // search box gets the room it needs
  const [searchFocus, setSearchFocus] = useState(false)
  const searching = searchFocus || query !== ''
  // Not searching: always one line (from about 400 px), the parts shrinking to fit (the search can get as small as
  // its icon). Searching (typing, or a search typed): one line only if the search keeps at least 115 px (the
  // sort shrinks first); otherwise the search gets the first line's room and the switches go to the next line.
  const oneLine = barW >= 446 && !(searching && barW < 591)
  const tight = oneLine && barW < 646
  const tighter = oneLine && barW < 566
  const wrappedSearch = !oneLine && searching && barW >= 446   // small screens keep their usual two lines
  // small screens: the search and the sort on the first line, the filter with the switches on the second
  const small = !oneLine && !wrappedSearch
  const [perPage, setPerPage] = useState(6)
  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setPerPage(Math.min(MAX_PER_ROW, Math.max(1, Math.floor((e.contentRect.width + GAP) / (CARD_W + GAP))))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const all = source === 'all'

  const q = query.trim().toLowerCase()
  const pMin = num(powerMin), pMax = num(powerMax), bMin = num(bonusMin), bMax = num(bonusMax)
  const inPower = (gh: number) => (pMin == null || gh >= pMin * unit) && (pMax == null || gh <= pMax * unit)
  const inBonus = (b: number) => (bMin == null || b >= bMin) && (bMax == null || b <= bMax)
  const anyFilter = sell.size > 0 || !!setF || cells.size > 0 || (tab === 'miners' && rars.size > 0) || pMin != null || pMax != null || bMin != null || bMax != null
  const order = <T,>(list: T[], power: (x: T) => number, bonus: (x: T) => number) => {
    if (sort === 'newest') return list
    if (sort === 'oldest') return [...list].reverse()
    const f = sort.startsWith('power') ? power : bonus, dir = sort.endsWith('desc') ? -1 : 1
    return [...list].sort((a, b) => (f(a) - f(b)) * dir)
  }

  // my items. Ones you brought down to 0 go last, except while editing: then they keep their place, to bring back
  const zerosLast = <T extends { count: number }>(l: T[]) => invEditing ? l : [...l.filter(g => g.count > 0), ...l.filter(g => !g.count)]
  const miners = useMemo(() => zerosLast(order(myMiners.filter(g => (!q || g.first.name.toLowerCase().includes(q)) && (!cells.size || cells.has(Math.min(2, g.first.cells)))
    && inPower(g.first.power) && inBonus(g.first.bonus) && (!rars.size || (g.first.level != null && rars.has(g.first.level))) && inSet(minerSet(g.first)) && inSell(minerSellable.get(norm(g.first.name)))), g => g.first.power, g => g.first.bonus)), [myMiners, q, cells, rars, pMin, pMax, unit, bMin, bMax, sort, setF, minerSet, sell, minerSellable, invEditing]) // eslint-disable-line react-hooks/exhaustive-deps
  const racks = useMemo(() => zerosLast(order(myRacks.filter(g => (!q || g.first.name.toLowerCase().includes(q)) && (!cells.size || cells.has(g.first.rows * 2)) && inBonus(g.first.bonus) && inSet(rackSet(g.first))
    && inSell((g.first.imageId ? rackSellable.get(g.first.imageId) : undefined) ?? rackSellable.get(norm(g.first.name)))),
    () => 0, g => g.first.bonus)), [myRacks, q, cells, bMin, bMax, sort, setF, rackSet, sell, rackSellable, invEditing]) // eslint-disable-line react-hooks/exhaustive-deps
  // everything in the database: a miner shows the rarities that pass the ranges
  const rarities = (d: Miner) => RARITY_KEYS.map((k, i) => [k, i] as const).filter(([k, i]) => d[k]?.power != null && (!rars.size || rars.has(i)) && inPower(d[k]!.power!) && inBonus(d[k]!.bonus ?? 0))
  // every miner at every rarity it has, as its own card (like your inventory), so each shows its power and bonus
  const dbM = useMemo(() => !all ? [] : order(
    dbMiners.filter(d => (!q || d.name.toLowerCase().includes(q)) && (!cells.size || cells.has(d.cell === 1 ? 1 : 2)) && inSet(dbMinerSet(d)) && inSell(d.sellable))
      // a miner's rarities newest first: Unreal (the latest merge) down to Common
      // with a set filter, only the rarities that count for the set (some sets take just one rarity)
      .flatMap(d => rarities(d).reverse().filter(([, lvl]) => !setF || inSet(dbMinerSet(d, lvl))).map(([k, lvl]) => ({ d, k, lvl, power: d[k]!.power!, bonus: d[k]!.bonus ?? 0 }))),
    x => x.power, x => x.bonus), [all, dbMiners, q, cells, rars, pMin, pMax, unit, bMin, bMax, sort, setF, dbMinerSet, sell]) // eslint-disable-line react-hooks/exhaustive-deps
  // newest first like the admin list: the release date, else when RollerCoin created the rack (its id)
  const dbRacksNewest = useMemo(() => [...dbRacks].sort((a, b) => addedTime(b.id ?? '', b.released) - addedTime(a.id ?? '', a.released) || a.name.localeCompare(b.name)), [dbRacks])
  const dbR = useMemo(() => !all ? [] : order(dbRacksNewest.filter(d => (!q || d.name.toLowerCase().includes(q)) && (!cells.size || cells.has(d.slots)) && inBonus(d.bonus) && inSet(d.set) && inSell(d.sellable)), () => 0, d => d.bonus),
    [all, dbRacksNewest, q, cells, bMin, bMax, sort, setF, sell]) // eslint-disable-line react-hooks/exhaustive-deps

  const list: number = tab === 'miners' ? (all ? dbM.length : miners.length) : (all ? dbR.length : racks.length)
  const pages = Math.max(1, Math.ceil(list / perPage))
  const pg = Math.min(page, pages - 1)
  const from = pg * perPage, to = from + perPage
  const label = 'text-[11px] font-bold uppercase tracking-wider text-slate-400'
  const inputCls = 'h-7 w-20 rounded-md border border-slate-700 bg-tint-0f0b17 px-2 text-xs text-white focus:border-purple-500 focus:outline-none'
  const iconBtn = (on: boolean) => cn('relative grid h-10 w-10 place-items-center rounded-xl border transition', on ? 'border-slate-500 bg-slate-700 text-white' : 'border-slate-700 text-slate-400 hover:text-white')
  const minerName = (m: OwnedMiner) => m.level != null ? LEVEL_NAMES[m.level]?.toLowerCase() : null
  // − count + under a card while editing the inventory
  const stepper = (count: number, canRemove: boolean | undefined, step: (dir: 1 | -1) => void) => (
    <div className="mt-1 flex items-center justify-between gap-1 px-0.5">
      <button type="button" onClick={() => step(-1)} disabled={!canRemove || count === 0} aria-label="One less"
        title="One less" className="grid h-5 w-5 place-items-center rounded bg-slate-700 text-white transition enabled:hover:bg-purple-500 disabled:opacity-30"><Minus className="h-3 w-3" /></button>
      <span className="text-xs font-bold tabular-nums text-white">{count}</span>
      <button type="button" onClick={() => step(1)} aria-label="One more" title="One more" className="grid h-5 w-5 place-items-center rounded bg-slate-700 text-white transition enabled:hover:bg-purple-500 disabled:opacity-30"><Plus className="h-3 w-3" /></button>
    </div>
  )
  const switchTab = (t: 'racks' | 'miners') => {
    if (t === tab) return
    saved.current[tab] = { cells, rars, powerMin, powerMax, bonusMin, bonusMax, setF, sell }
    const f = saved.current[t]
    setCells(f.cells); setRars(f.rars); setPowerMin(f.powerMin); setPowerMax(f.powerMax)
    setBonusMin(f.bonusMin); setBonusMax(f.bonusMax); setSetF(f.setF); setSell(f.sell)
    setTab(t); setPage(0)
  }

  // dragging works while editing the room (not while editing the inventory itself)
  const canDrag = !!drag && editing && !invEditing
  /** the card being dragged now */
  const isDragged = (d: RoomDrag) => {
    const c = drag?.current
    if (!c || c.kind !== d.kind) return false
    if (c.kind === 'miner' && d.kind === 'miner') return c.uid === d.uid
    if (c.kind === 'dbMiner' && d.kind === 'dbMiner') return c.id === d.id && c.level === d.level
    if (c.kind === 'invRack' && d.kind === 'invRack') return c.rack.id === d.rack.id
    if (c.kind === 'dbRack' && d.kind === 'dbRack') return (c.rack.id ?? c.rack.name) === (d.rack.id ?? d.rack.name)
    return false
  }
  const dragOf = (d: RoomDrag) => (canDrag ? {
    start: () => drag!.start(d), end: drag!.end,
    kind: (d.kind === 'miner' || d.kind === 'dbMiner' ? 'miner' : 'rack') as 'miner' | 'rack',
  } : undefined)
  const [dropOver, setDropOver] = useState(false)
  useEffect(() => { if (!drag?.fromRoom) setDropOver(false) }, [drag?.fromRoom])
  return (
    <div className={cn('relative space-y-3 rounded-2xl border bg-tint-14111f p-3 transition', drag?.fromRoom ? (dropOver ? 'border-red-400 bg-red-500/10' : 'border-dashed border-slate-500') : 'border-slate-800')}
      {...(drag?.fromRoom ? {
        onDragOver: (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropOver(true) },
        onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropOver(false) },
        onDrop: (e: React.DragEvent) => { e.preventDefault(); setDropOver(false); drag.dropHere() },
      } : {})}>
      {drag?.fromRoom && (
        <p className="pointer-events-none absolute inset-x-0 top-1 z-10 text-center text-xs font-semibold text-red-200">Drop here to take it off</p>
      )}
      {/* toolbar: search, filters, sort · Racks / Miners · My items / All items. In a narrow window the two
          choices drop to their own line together (side by side), instead of scattering */}
      <div ref={barRef} className={cn('relative flex items-center', oneLine ? 'flex-nowrap' : 'flex-wrap', tight ? 'gap-1.5' : 'gap-2')}>
        <div className={cn('relative flex-1', wrappedSearch ? 'min-w-[160px]' : 'max-w-[16rem]', oneLine ? (searching ? 'min-w-[115px]' : tighter ? 'min-w-[52px]' : 'min-w-[64px]') : !wrappedSearch && 'min-w-[110px] basis-[110px]')}>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} onFocus={() => setSearchFocus(true)} onBlur={() => setSearchFocus(false)} placeholder={tight ? 'Search' : `Search ${tab}…`}
            className={cn('h-10 w-full rounded-xl border border-slate-700 bg-tint-0f0b17 text-sm text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none', tighter ? 'pl-9' : 'pl-10', query ? 'pr-9' : tighter ? 'pr-1.5' : 'pr-3')} />
          {query && <button type="button" onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white" aria-label="Clear search"><X className="h-4 w-4" /></button>}
        </div>
        <label className={cn('relative flex items-center', oneLine ? (tighter ? 'w-[110px] shrink-0' : 'min-w-[104px] shrink-[3] basis-[190px]') : wrappedSearch ? 'w-[170px] shrink-0' : 'min-w-[150px] flex-1')}>
          <ArrowUpDown className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <select value={sort} onChange={e => setSort(e.target.value as SortKey)} title="Sort"
            className={cn('h-10 rounded-xl border border-slate-700 bg-tint-0f0b17 pl-8 pr-1 text-sm text-white focus:border-purple-500 focus:outline-none', 'w-full min-w-0')}>
            {SORTS.filter(s => tab === 'miners' || !s.key.startsWith('power')).map(s => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </label>
        <button ref={filterBtnRef} type="button" onClick={() => setShowFilters(s => !s)} className={cn(iconBtn(showFilters || anyFilter), small && 'order-last')} title="Filters" aria-expanded={showFilters}>
          <Filter className="h-4 w-4" />{anyFilter && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-purple-400" />}
        </button>
        <button type="button" onClick={() => setInvEditing(v => !v)} className={cn(iconBtn(invEditing), small && 'order-last')} aria-pressed={invEditing}
          title={invEditing ? 'Done editing your inventory' : 'Edit your inventory: add, remove or change how many you have'}>
          <PencilLine className="h-4 w-4" />{editCount > 0 && !invEditing && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-purple-400" />}
        </button>
        {/* a choice (what the list shows), so the same solid joined buttons as My items / All items */}
        <div className={cn('flex items-center', oneLine ? 'ml-auto shrink-0 flex-nowrap' : 'ml-auto flex-wrap', small && 'order-last', tight ? 'gap-1.5' : 'gap-2')}>
        <div role="radiogroup" aria-label="Racks or miners" className="flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
          {(['racks', 'miners'] as const).map(t => (
            <button key={t} type="button" role="radio" onClick={() => switchTab(t)} aria-checked={tab === t}
              className={cn(tighter ? 'px-1.5 py-2.5 text-[11px]' : tight ? 'px-2 py-2.5' : 'px-2.5 py-2.5', 'capitalize transition', tab === t ? 'choice-on' : 'text-slate-400 hover:text-white')}>{t}</button>
          ))}
        </div>
        {(
          <div className="flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold" title="Your inventory, or anything from the database">
            {([['mine', 'My items'], ['all', 'All items']] as const).map(([id, l]) => (
              <button key={id} type="button" onClick={() => { setSource(id); setPage(0) }} aria-pressed={source === id}
                className={cn('whitespace-nowrap py-2.5 transition', tighter ? 'px-1.5 text-[11px]' : tight ? 'px-2' : 'px-2.5', source === id ? 'choice-on' : 'text-slate-400 hover:text-white')}>{l}</button>
            ))}
          </div>
        )}
        </div>
      {/* the filters as an overlay under the toolbar, on top of the cards; a click outside or Esc closes it */}
      {showFilters && (
        <div ref={filterPanelRef} style={filterAt ?? undefined} className="absolute z-30 flex flex-wrap items-start gap-x-8 gap-y-3 rounded-xl border border-slate-700 bg-tint-1b1830 p-3 shadow-2xl shadow-black/60">
          <div className="flex flex-col gap-1.5">
            <span className={label}>Cells</span>
            <div className="flex h-7 items-center gap-3.5">
              {(tab === 'miners' ? [1, 2] : [6, 8]).map(c => <CheckPill key={c} on={cells.has(c)} onClick={() => setCells(s => toggled(s, c))}>{c}</CheckPill>)}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={label}>Sellable</span>
            <div className="flex h-7 items-center gap-3.5 whitespace-nowrap">
              {/* the same icons as the Miner Collection */}
              <CheckPill on={sell.has('yes')} onClick={() => { setSell(s => toggled(s, 'yes')); setPage(0) }} title="Sellable"><img src={sellableIcon} alt="Sellable" className="h-4 w-4" /></CheckPill>
              <CheckPill on={sell.has('no')} onClick={() => { setSell(s => toggled(s, 'no')); setPage(0) }} title="Not sellable"><img src={unsellableIcon} alt="Not sellable" className="h-4 w-4" /></CheckPill>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className={label}>Set</span>
            <select value={setF} onChange={e => { setSetF(e.target.value); setPage(0) }}
              className="h-7 max-w-[180px] rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 text-xs text-white focus:border-purple-500 focus:outline-none">
              <option value="">Any</option>
              <option value="in">Part of a set</option>
              <option value="out">Not in a set</option>
              {setNames.length > 0 && <optgroup label="Set">{setNames.map(n => <option key={n} value={n}>{n}</option>)}</optgroup>}
            </select>
          </div>
          {tab === 'miners' && (
            <div className="flex flex-col gap-1.5">
              <span className={label}>Rarity</span>
              <div className="flex h-7 items-center gap-3.5">
                {RARITY_KEYS.map((r, i) => (
                  <CheckPill key={r} on={rars.has(i)} onClick={() => setRars(s => toggled(s, i))} title={LEVEL_NAMES[i]}><RarityIcon rarity={r} size={14} /></CheckPill>
                ))}
              </div>
            </div>
          )}
          {tab === 'miners' && (
            <div className="flex flex-col gap-1.5">
              <span className={label}>Power</span>
              <div className="flex h-7 items-center gap-2">
                <input type="number" min={0} step="any" value={powerMin} onChange={e => setPowerMin(e.target.value)} placeholder="Min" className={inputCls} />
                <span className="text-xs text-slate-500">to</span>
                <input type="number" min={0} step="any" value={powerMax} onChange={e => setPowerMax(e.target.value)} placeholder="Max" className={inputCls} />
                <select value={unit} onChange={e => setUnit(Number(e.target.value))} className="h-7 rounded-md border border-slate-700 bg-tint-0f0b17 px-1.5 text-xs text-white">
                  {POWER_UNITS.map(u => <option key={u.label} value={u.mult}>{u.label}</option>)}
                </select>
              </div>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <span className={label}>Bonus (%)</span>
            <div className="flex h-7 items-center gap-2">
              <input type="number" min={0} step="any" value={bonusMin} onChange={e => setBonusMin(e.target.value)} placeholder="Min" className={inputCls} />
              <span className="text-xs text-slate-500">to</span>
              <input type="number" min={0} step="any" value={bonusMax} onChange={e => setBonusMax(e.target.value)} placeholder="Max" className={inputCls} />
            </div>
          </div>
          {anyFilter && <button type="button" onClick={() => { setSell(new Set()); setSetF(''); setCells(new Set()); setRars(new Set()); setPowerMin(''); setPowerMax(''); setBonusMin(''); setBonusMax('') }} className="self-end text-xs text-purple-300 hover:text-white">Clear filters</button>}
        </div>
      )}
      </div>

      {/* editing the inventory: what a tap does, and the way back to the paste */}
      {(invEditing || editCount > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs text-slate-300">
          <span className="min-w-0">
            {invEditing
              ? (addedMsg ?? (all ? 'Click an item to add it to your inventory.' : 'Use − and + on a card to change how many you have.'))
              : `Inventory edited · ${editCount} change${editCount === 1 ? '' : 's'}`}
            <span className="text-slate-500"> · Cleared when you paste again</span>
          </span>
          <span className="ml-auto flex items-center gap-3">
            {editCount > 0 && (
              <button type="button" onClick={onResetEdits} className="inline-flex items-center gap-1 text-purple-300 hover:text-white" title="Back to exactly what you pasted">
                <RotateCcw className="h-3.5 w-3.5" />Reset Edits
              </button>
            )}
            {invEditing && <button type="button" onClick={() => setInvEditing(false)} className="font-semibold text-white hover:text-purple-200">Done</button>}
          </span>
        </div>
      )}

      <div className="flex items-stretch gap-1">
      <button type="button" onClick={() => setPage(pg - 1)} disabled={pg === 0} aria-label="Previous"
        className="grid w-5 shrink-0 place-items-center text-slate-400 transition enabled:hover:text-white disabled:opacity-25">
        <ChevronLeft className="h-5 w-5" />
      </button>
      <div ref={rowRef} className="grid min-w-0 flex-1" style={{ gridTemplateColumns: `repeat(${perPage}, minmax(0, 1fr))`, gap: GAP }}>
        {tab === 'miners' && !all && miners.slice(from, to).map(g => (
          <Card key={g.key} active={editing && !invEditing && g.count > 0} onClick={() => onAddMiner(g.first)} rarity={minerName(g.first)} count={g.count} name={g.first.name}
            onDrag={g.count > 0 ? dragOf({ kind: 'miner', uid: g.first.uid }) : undefined} dragged={isDragged({ kind: 'miner', uid: g.first.uid })}
            edit={g} controls={invEditing && stepper(g.count, g.canRemove, dir => onStepMiner(g, dir))}
            pic={<Pic urls={imageFor(g.first)} />}
            stats={<>{formatHashrate(g.first.power)}<span className="font-normal text-slate-500"> | </span><span className="text-cyan-300">{g.first.bonus}%</span></>} />
        ))}
        {tab === 'miners' && all && dbM.slice(from, to).map(x => (
          <Card key={`${x.d.id}:${x.k}`} active={editing || invEditing} rarity={x.k} name={x.d.name} onDrag={dragOf({ kind: 'dbMiner', id: x.d.id, level: x.lvl })} dragged={isDragged({ kind: 'dbMiner', id: x.d.id, level: x.lvl })}
            onClick={() => { if (invEditing) { onAddDbMinerToInv(x.d, x.lvl); sayAdded(`${x.d.name} (${LEVEL_NAMES[x.lvl]})`) } else onAddDbMiner(x.d, x.lvl) }}
            clickTitle={invEditing ? 'Add to your inventory' : undefined}
            pic={<Pic urls={[RC.minerImage(x.d.id), RC.minerImagePng(x.d.id)]} />}
            stats={<>{formatHashrate(x.power)}<span className="font-normal text-slate-500"> | </span><span className="text-cyan-300">{x.bonus}%</span></>} />
        ))}
        {tab === 'racks' && !all && racks.slice(from, to).map(g => (
          <Card key={g.key} active={editing && !invEditing && g.count > 0} onClick={() => onAddRack(g.first)} count={g.count} name={g.first.name}
            onDrag={g.count > 0 ? dragOf({ kind: 'invRack', rack: g.first }) : undefined} dragged={isDragged({ kind: 'invRack', rack: g.first })}
            edit={g} controls={invEditing && stepper(g.count, g.canRemove, dir => onStepRack(g, dir))}
            pic={<Pic urls={[RC.rackImage(g.first.imageId ?? '5a4e4aca032ecc8ffe42ed81')]} />}
            stats={<span className="text-cyan-300">{g.first.bonus}%</span>} />
        ))}
        {tab === 'racks' && all && dbR.slice(from, to).map(d => (
          <Card key={d.id ?? d.name} active={editing || invEditing} name={d.name} onDrag={dragOf({ kind: 'dbRack', rack: d })} dragged={isDragged({ kind: 'dbRack', rack: d })}
            onClick={() => { if (invEditing) { onAddDbRackToInv(d); sayAdded(d.name) } else onAddDbRack(d) }}
            clickTitle={invEditing ? 'Add to your inventory' : undefined} pic={d.id ? <Pic urls={[RC.rackImage(d.id)]} /> : null}
            stats={<span className="text-cyan-300">{d.bonus}%</span>} />
        ))}
        {list === 0 && <p className="col-span-full grid min-h-[140px] place-items-center text-center text-sm text-slate-500">{q || anyFilter ? 'Nothing matches.' : tab === 'miners' ? emptyHint.miners : emptyHint.racks}</p>}
      </div>
      <button type="button" onClick={() => setPage(pg + 1)} disabled={pg >= pages - 1} aria-label="Next"
        className="grid w-5 shrink-0 place-items-center text-slate-400 transition enabled:hover:text-white disabled:opacity-25">
        <ChevronRight className="h-5 w-5" />
      </button>
      </div>
      {list > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums">
          <span>{from + 1}–{Math.min(to, list)} of {list}</span>
          {pages > 1 && <PageJump page={pg} pages={pages} onGo={setPage} />}
        </div>
      )}
    </div>
  )
}
