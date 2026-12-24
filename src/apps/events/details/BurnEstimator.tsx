import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, ClipboardPaste, Clock, Eraser, Flame, Search, X, ListChecks } from 'lucide-react'
import { useElementWidth } from '../../../hooks/useElementWidth'
import { RC, formatHashrate } from '../../../lib/utils'
import { rcImg } from '../../../lib/rcImage'
import { NumberStepper } from '../../../components/NumberStepper'
import { RarityCorner } from '../../../components/RarityIcon'
import { useMiners } from '../../../hooks/useMiners'
import { parseInventoryText, parseHashrate, parseRoomJson, matchToRoom, type OwnedMiner } from '../../room-simulator/optimizer'
import { UsernameFetch } from '../../../components/UsernameFetch'
import { InfoTip } from '../../../components/InfoTip'
import { Pager } from '../../../components/Pager'
import { objectIdTime } from '../../../lib/addedOrder'

/**
 * Burning event points: 500 per 1 Ph/s of the miner's power (its bonus doesn't count).
 * Checked against RollerCoin's burn page: 13.5 Eh/s → 6,750,000, 1.65 Eh/s → 825,000.
 */
export const POINTS_PER_PH = 500
export const burnPoints = (powerGh: number) => Math.round(powerGh / 1e6 * POINTS_PER_PH)

const LS_PASTE = 'rollertoolkit_burn_paste'
const LS_BURN = 'rollertoolkit_burn_counts'
const LS_SORT = 'rollertoolkit_burn_sort'
const LS_ROOM = 'rollertoolkit_burn_room'
const LS_USE_ROOM = 'rollertoolkit_burn_use_room'
const LS_SKIP_ROOM_INV = 'rollertoolkit_burn_skip_room_inventory'
/** the points you already have and the points you're aiming for */
const LS_GOAL = 'rollertoolkit_burn_goal'
/** the inventory pasted in the Room Simulator (reused when there's no paste here) */
const LS_ROOM_INV = 'rollertoolkit_optimizer_inventory'
const load = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage unavailable */ } }

const RARITIES = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal'] as const
const normName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

type SortId = 'points-desc' | 'points-asc' | 'power-desc' | 'power-asc' | 'bonus-desc' | 'bonus-asc'
const SORTS: { id: SortId; label: string }[] = [
  { id: 'points-desc', label: 'Points: High – Low' }, { id: 'points-asc', label: 'Points: Low – High' },
  { id: 'power-desc', label: 'Power: High – Low' }, { id: 'power-asc', label: 'Power: Low – High' },
  { id: 'bonus-desc', label: 'Bonus: High – Low' }, { id: 'bonus-asc', label: 'Bonus: Low – High' },
]
/** the cards: at least this wide, this far apart, and three full rows a page */
const CARD_MIN = 170, CARD_GAP = 10, ROWS = 3

interface Group { key: string; name: string; power: number; bonus: number; count: number; inRoom: number; imageId?: string; rarity?: string; isNew: boolean }

/**
 * The burn page itself, copied as text: each miner is "points / name / power+bonus" ("6750000", "Welcome Can",
 * "13.500 Eh/s+52%"), one block per copy. Anything else goes to the inventory reader (page text or JSON).
 */
function parseBurnPage(text: string): OwnedMiner[] | null {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
  const miners: OwnedMiner[] = []
  for (let i = 1; i < lines.length; i++) {
    const m = lines[i].match(/^([\d.,]+\s*[gtpez]h\/s)\s*\|?\s*\+?\s*([\d.]+)%?$/i)
    if (!m) continue
    const name = lines[i - 1]
    if (!/[a-z]/i.test(name) || /^\d[\d,.]*$/.test(name)) continue
    const power = parseHashrate(m[1])
    if (!power) continue
    miners.push({ uid: `b${i}`, key: `${name.toLowerCase()}:${Math.round(power)}`, name, cells: 2, power, bonus: Number(m[2]) || 0, level: null, source: 'inventory' })
  }
  return miners.length ? miners : null
}

function readMiners(text: string): { miners: OwnedMiner[]; error: string | null } {
  if (!text.trim()) return { miners: [], error: null }
  const fromBurn = /^\s*[[{]/.test(text) ? null : parseBurnPage(text)
  if (fromBurn) return { miners: fromBurn, error: null }
  try {
    const r = parseInventoryText(text, [], [], 'miners')
    return { miners: r.miners, error: r.miners.length ? null : 'No miners found in this paste.' }
  } catch (e) {
    return { miners: [], error: e instanceof Error ? e.message : 'Could not read this paste.' }
  }
}

/** points as RollerCoin writes them: 6,750,000 */
const num = (x: number) => Math.round(x).toLocaleString('en-US')

/** the event's coin (ECOIN): what the burn page shows each miner's points in */
const ecoin = RC.currencyIcon('ecoin')
export const CoinIcon = ({ cls }: { cls: string }) => <img src={ecoin} alt="" className={`${cls} object-contain`} />

/** 151 h → "6d 7h", 45 min → "45m" */
const span = (ms: number) => {
  const m = Math.round(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  return [d && `${d}d`, h && `${h}h`, !d && mm && `${mm}m`].filter(Boolean).join(' ') || '0m'
}

export default function BurnEstimator({ start, end, slots, burnMs, icon, onPoints }: {
  /** when the event ends, how many miners burn at once and how long one burn takes (from the event's data) */
  end?: string | null
  slots?: number | null
  burnMs?: number | null
  /** the event's own burning icon (its reward icon), shown by the title */
  icon?: string | null
  /** when the event started: miners released after it give no points */
  start: string | null
  /** the points of the miners picked to burn (the levels track shows what they reach) */
  onPoints?: (points: number) => void
}) {
  const [paste, setPaste] = useState(() => load(LS_PASTE))
  // the Room Simulator's inventory is used while nothing is pasted here, unless "Clear all" was pressed
  const [skipRoomInv, setSkipRoomInv] = useState(() => load(LS_SKIP_ROOM_INV) === '1')
  const roomInv = skipRoomInv ? '' : load(LS_ROOM_INV)
  const source = paste.trim() ? paste : roomInv
  const { miners: invMiners, error } = useMemo(() => readMiners(source), [source])
  const { miners: db } = useMiners()
  // the clock, for the time left in the event (once a minute is plenty)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t) }, [])

  // the room, fetched by username (its miners can be burned too, once taken out)
  const [roomText, setRoomText] = useState(() => load(LS_ROOM))
  const [useRoom, setUseRoom] = useState(() => load(LS_USE_ROOM) !== '0')
  const roomMiners = useMemo(() => { try { return roomText ? parseRoomJson(roomText).miners : [] } catch { return [] } }, [roomText])
  const miners = useMemo(() => useRoom && roomMiners.length ? [...roomMiners, ...matchToRoom(roomMiners, invMiners)] : invMiners, [useRoom, roomMiners, invMiners])
  const startTime = start ? Date.parse(start) : NaN

  // one card per miner model and power, the most points first; picture and rarity from the miner database
  const groups = useMemo(() => {
    const byName = new Map(db.map(m => [normName(m.name), m]))
    const map = new Map<string, Group>()
    for (const m of miners) {
      const key = `${m.name.toLowerCase()}:${Math.round(m.power)}`
      const g = map.get(key)
      if (g) { g.count++; if (m.source === 'room') g.inRoom++; continue }
      const found = byName.get(normName(m.name))
      // the rarity whose power is nearest (the pages round power to 3 digits)
      const rarity = found ? RARITIES.map(r => ({ r, p: found[r]?.power })).filter(x => x.p)
        .sort((a, b) => Math.abs(a.p! - m.power) - Math.abs(b.p! - m.power))[0] : undefined
      const close = rarity && Math.abs(rarity.p! - m.power) <= m.power * 0.01
      // released during the event: no points. When it was added to our miner database is the best sign of its
      // release (RollerCoin makes the market listings days or weeks before a miner comes out, so those come too early)
      const added = found?.created_at ? Date.parse(found.created_at) : NaN
      const firstListed = found ? Math.min(...RARITIES.map(r => objectIdTime(found[r]?.market_id ?? '') ?? Infinity)) : Infinity
      const isNew = Number.isFinite(startTime) && ((Number.isFinite(added) && added >= startTime) || (Number.isFinite(firstListed) && firstListed >= startTime))
      map.set(key, { key, name: m.name, power: m.power, bonus: m.bonus, count: 1, inRoom: m.source === 'room' ? 1 : 0, imageId: m.imageId ?? found?.id, rarity: close ? rarity.r : undefined, isNew })
    }
    return [...map.values()].sort((a, b) => b.power - a.power || a.name.localeCompare(b.name))
  }, [miners, db, startTime])
  const pointsOf = (g: Group) => g.isNew ? 0 : burnPoints(g.power)

  // how many of each to burn (none until you choose), kept for next time
  const [burn, setBurn] = useState<Record<string, number>>(() => { try { return JSON.parse(load(LS_BURN) || '{}') } catch { return {} } })
  useEffect(() => save(LS_BURN, JSON.stringify(burn)), [burn])
  const burning = (g: Group) => Math.min(g.count, burn[g.key] ?? 0)

  const all = groups.reduce((sum, g) => sum + pointsOf(g) * g.count, 0)
  const picked = groups.reduce((sum, g) => sum + pointsOf(g) * burning(g), 0)
  const pickedCount = groups.reduce((sum, g) => sum + burning(g), 0)
  useEffect(() => { onPoints?.(picked) }, [picked]) // eslint-disable-line react-hooks/exhaustive-deps

  // the list's sort (the target pick follows it too)
  const [sort, setSortRaw] = useState<SortId>(() => (SORTS.some(x => x.id === load(LS_SORT)) ? load(LS_SORT) : 'points-desc') as SortId)
  const setSort = (v: SortId) => { setSortRaw(v); save(LS_SORT, v) }

  // your eCoins now and the eCoins you want: how many more that takes
  const [goal, setGoalRaw] = useState<{ have: string; want: string }>(() => { try { return { have: '', want: '', ...JSON.parse(load(LS_GOAL) || '{}') } } catch { return { have: '', want: '' } } })
  const setGoal = (k: 'have' | 'want', v: string) => setGoalRaw(g => { const next = { ...g, [k]: v.replace(/[^\d]/g, '') }; save(LS_GOAL, JSON.stringify(next)); return next })
  const have = Number(goal.have) || 0, want = Number(goal.want) || 0
  const need = Math.max(0, want - have)
  /**
   * Burn to target, in the order of the sort you chose (from the top of the list):
   *  - a miner is only taken if it doesn't go past the points still needed (a 5M miner isn't used up for 2.5M)
   *  - never more miners than can still be burned before the event ends (its slots × the burns left)
   *  - what's left at the end (or for the last slot) is covered by the smallest miner that covers it
   * If even that can't reach the target in time, it falls back to the strongest miners left.
   */
  const targetBurn = useMemo(() => {
    if (!want) return null
    const [by, dir] = sort.split('-') as ['points' | 'power' | 'bonus', 'asc' | 'desc']
    const k = dir === 'asc' ? 1 : -1
    const ordered = [...groups].sort((a, b) => (by === 'bonus' ? (a.bonus - b.bonus) || (a.power - b.power) : a.power - b.power) * k || a.name.localeCompare(b.name))
    const units: { key: string; pts: number; used?: boolean }[] = []
    for (const g of ordered) {
      const pts = pointsOf(g)
      if (pts > 0) for (let i = 0; i < g.count; i++) units.push({ key: g.key, pts })
    }
    // how many can still be burned: whole burns left × miners per burn (no limit for an event that's over)
    const left = end ? Date.parse(end) - now : NaN
    const maxCount = slots && burnMs && Number.isFinite(left) && left > 0 ? slots * Math.max(1, Math.floor(left / burnMs)) : Infinity
    let remaining = need, count = 0
    const take = (u: (typeof units)[number]) => { u.used = true; remaining -= u.pts; count++ }
    for (const u of units) {
      if (remaining <= 0 || count >= maxCount) break
      const lastSlot = maxCount - count === 1
      if (u.pts <= remaining && (!lastSlot || u.pts >= remaining)) take(u)
    }
    // the rest: the smallest single miner that covers it
    if (remaining > 0 && count < maxCount) {
      const cover = units.filter(u => !u.used && u.pts >= remaining).sort((a, b) => a.pts - b.pts)[0]
      if (cover) take(cover)
    }
    // still short (nothing covers it in the time left): the strongest miners left, whatever the time
    if (remaining > 0) for (const u of units.filter(x => !x.used).sort((a, b) => b.pts - a.pts)) { if (remaining <= 0) break; take(u) }
    const counts: Record<string, number> = Object.fromEntries(groups.map(g => [g.key, 0]))
    let sum = 0
    for (const u of units) if (u.used) { counts[u.key]++; sum += u.pts }
    return { counts, points: sum, enough: sum >= need }
  }, [groups, want, need, sort, end, slots, burnMs, Math.floor(now / 60000)]) // eslint-disable-line react-hooks/exhaustive-deps
  const onTarget = !!targetBurn && groups.length > 0 && groups.every(g => burning(g) === (targetBurn.counts[g.key] ?? 0))

  const setPasteSaved = (v: string) => {
    setPaste(v); save(LS_PASTE, v)
    if (v.trim() && skipRoomInv) { setSkipRoomInv(false); save(LS_SKIP_ROOM_INV, '') }
  }

  // where the miners come from: a dropdown over the page (room by username or pasted, and the inventory)
  // closed until asked for: it floats over everything, so it shouldn't pop up on its own
  const [sourceOpen, setSourceOpen] = useState(false)
  const sourceRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  // the panel is drawn on the page itself (the event card would cut it off), at the button's right edge:
  // below it, or above it when there's more room there; never past the screen's edge
  const [panelAt, setPanelAt] = useState<{ top?: number; bottom?: number; right: number; maxH: number } | null>(null)
  useLayoutEffect(() => {
    if (!sourceOpen) { setPanelAt(null); return }
    const place = () => {
      const b = sourceRef.current?.getBoundingClientRect()
      if (!b) return
      const below = window.innerHeight - b.bottom - 16, above = b.top - 16
      const right = Math.max(8, window.innerWidth - b.right)
      setPanelAt(below >= 380 || below >= above
        ? { top: b.bottom + 8, right, maxH: below }
        : { bottom: window.innerHeight - b.top + 8, right, maxH: above })
    }
    place()
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true)
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true) }
  }, [sourceOpen])
  useEffect(() => {
    if (!sourceOpen) return
    const close = (e: MouseEvent) => {
      const t = e.target as Element
      // clicks in the panel, on its button, or in an ⓘ popup keep it open
      if (sourceRef.current?.contains(t) || panelRef.current?.contains(t) || t.closest?.('[role="tooltip"]')) return
      setSourceOpen(false)
    }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setSourceOpen(false) }
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc) }
  }, [sourceOpen])
  /** forget the room, the inventory and the burn choices (the Room Simulator's own paste is left alone) */
  const clearAll = () => {
    setRoomText(''); save(LS_ROOM, '')
    setPaste(''); save(LS_PASTE, '')
    setSkipRoomInv(true); save(LS_SKIP_ROOM_INV, '1')
    setBurn({}); setQuery(''); setPage(1)
  }
  const setRoom = (t: string) => { setRoomText(t); save(LS_ROOM, t); if (t) { setUseRoom(true); save(LS_USE_ROOM, '1') } }
  const labelCls = 'mb-1.5 flex items-center gap-1 text-sm font-semibold text-slate-300'
  const pasteCls = 'w-full h-[42px] min-h-[42px] bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 px-3 py-[12px] leading-[16px] focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600 placeholder:font-sans'

  // the list: sorted, searched, and only the first rows until "Show all"
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  // only the miners set to burn (with hundreds of miners, the picked ones are spread over many pages)
  const [pickedOnly, setPickedOnly] = useState(false)
  const listed = useMemo(() => {
    const [by, dir] = sort.split('-') as ['points' | 'power' | 'bonus', 'asc' | 'desc']
    const k = dir === 'asc' ? 1 : -1
    const q = query.trim().toLowerCase()
    return groups.filter(g => (!q || g.name.toLowerCase().includes(q)) && (!pickedOnly || burning(g) > 0))
      .sort((a, b) => (by === 'bonus' ? (a.bonus - b.bonus) || (a.power - b.power) : a.power - b.power) * k || a.name.localeCompare(b.name))
  }, [groups, sort, query, pickedOnly, burn]) // eslint-disable-line react-hooks/exhaustive-deps
  // as many cards a row as fit, three rows a page (so the last row of a full page is never half empty)
  const [gridRef, gridW] = useElementWidth<HTMLDivElement>()
  // a narrow window (by the card's own width): the total goes under the title, the toolbar on two rows
  const [rootRef, rootW] = useElementWidth<HTMLDivElement>()
  const narrow = rootW > 0 && rootW < 720
  // very narrow: search and sort each get their own full row
  const tiny = rootW > 0 && rootW < 480
  // medium: the burn buttons stay compact, with Room & inventory beside them on the same row
  const medium = narrow && !tiny
  // the total sits on the right of the title down to this width; below it, under the title
  const stackHead = rootW > 0 && rootW < 560
  const cols = Math.max(1, Math.floor((gridW + CARD_GAP) / (CARD_MIN + CARD_GAP)))
  const PER_PAGE = cols * ROWS
  const pages = Math.max(1, Math.ceil(listed.length / PER_PAGE))
  const pg = Math.min(page, pages)
  const shown = listed.slice((pg - 1) * PER_PAGE, pg * PER_PAGE)

  // Room & inventory: the button, and its panel drawn over the page
  const sourceBox = (
        <div ref={sourceRef} className={`relative ${narrow ? 'min-w-fit flex-1 shrink-0' : 'shrink-0'}`}>
          <button type="button" onClick={() => setSourceOpen(o => !o)} aria-expanded={sourceOpen}
            className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm transition ${narrow ? 'w-full' : ''} ${sourceOpen ? 'border-purple-500 bg-purple-500/15 text-white' : 'border-slate-700 bg-tint-0f0b17 text-slate-300 hover:text-white'}`}>
            {/* when stretched, it reads like the sort box beside it: label on the left, arrow on the right */}
            <ClipboardPaste className="h-4 w-4 shrink-0 text-slate-400" />Room &amp; inventory<ChevronDown className={`h-4 w-4 shrink-0 transition ${narrow ? 'ml-auto' : ''} ${sourceOpen ? 'rotate-180' : ''}`} />
          </button>
          {sourceOpen && createPortal(
            <div ref={panelRef} style={panelAt ? { top: panelAt.top, bottom: panelAt.bottom, right: panelAt.right, maxHeight: panelAt.maxH } : { top: -9999, right: 0 }}
              className="fixed z-[1050] w-[min(400px,calc(100vw-1rem))] space-y-3 overflow-y-auto rounded-xl border border-slate-700 bg-tint-1d1730 p-3 shadow-2xl shadow-black/60">
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-white">Room &amp; inventory</p>
                <span className="ml-auto mr-0.5">
                  {(roomText || paste || roomInv) && (
                    <button type="button" onClick={clearAll} title="Clear all" aria-label="Clear all" className="rounded-md p-1 text-slate-400 hover:bg-red-500/10 hover:text-red-300"><Eraser className="h-4 w-4" /></button>
                  )}
                </span>
                <button type="button" onClick={() => setSourceOpen(false)} aria-label="Close" className="rounded-md p-1 text-slate-400 hover:bg-white/5 hover:text-white"><X className="h-4 w-4" /></button>
              </div>
              <div>
                <p className={labelCls}>Room <span className="font-normal text-slate-500">(username)</span></p>
                <UsernameFetch onLoaded={d => setRoom(JSON.stringify(d.room))} />
              </div>
              {roomMiners.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={useRoom} onChange={e => { setUseRoom(e.target.checked); save(LS_USE_ROOM, e.target.checked ? '1' : '0') }} className="accent-purple-500" />
                  Include the {roomMiners.length} miners in my room
                </label>
              )}
              <div>
                <p className={labelCls}>
                  Inventory
                  <InfoTip title="How to copy your inventory" align="right">
                    <li>Easiest: on rollercoin.com open <b>Inventory → Miners</b> (or the burn page), select all the cards (Ctrl+A) and paste them.</li>
                    <li>Exact data: press <b>F12</b> → <b>Network</b> → <b>Fetch/XHR</b>, filter <b>inventory</b>, click <b>Miners</b>, then copy the <b>Response</b> of <b>storage/inventory/miners…</b>.</li>
                  </InfoTip>
                </p>
                <textarea value={paste} onChange={e => setPasteSaved(e.target.value)} placeholder="Paste your inventory miners" spellCheck={false} rows={1} className={pasteCls} />
                {!paste.trim() && roomInv && <p className="mt-1 text-[11px] text-slate-500">Using the inventory you pasted in the Room Simulator.</p>}
              </div>
              {error && <p className="text-xs text-red-300">{error}</p>}
            </div>,
            document.body,
          )}
        </div>
  )

  return (
    <div ref={rootRef} className="space-y-4 rounded-xl border border-slate-700 bg-tint-1d1730 p-4">
      {/* the title, and the total: the number that matters most (top right, or under the title when narrow) */}
      <div className={stackHead ? 'space-y-3' : 'flex items-start justify-between gap-4'}>
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-display text-lg font-bold text-white">
            {icon ? <img src={rcImg(icon)} alt="" className="h-6 w-6 object-contain" style={{ imageRendering: 'pixelated' }} /> : <Flame className="h-5 w-5 text-orange-300" />}Estimate your points
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">{POINTS_PER_PH} points per 1 Ph/s of miner power (the bonus doesn't count). Miners released during the event give none.</p>
        </div>
        <div className={stackHead ? 'rounded-xl border border-slate-700/70 bg-black/20 px-3 py-2.5' : 'shrink-0 text-right'}>
          <p className={`flex items-center gap-2 font-display font-bold leading-none tabular-nums text-white ${tiny ? 'text-2xl' : 'text-3xl'} ${stackHead ? '' : 'justify-end'}`}><CoinIcon cls={`${tiny ? 'h-5 w-5' : narrow ? 'h-6 w-6' : 'h-7 w-7'} shrink-0`} /><span className="whitespace-nowrap">{num(picked)}</span></p>
          <p className="mt-1 text-xs tabular-nums text-slate-400">
            {groups.length ? <>Burning {pickedCount} of {miners.length} miners{picked !== all ? <> · all: {num(all)}</> : null}</> : 'Add your miners'}
          </p>
          {/* how long burning them takes: a batch of "slots" miners at a time, each batch one burn time */}
          {pickedCount > 0 && slots && burnMs ? (() => {
            const batches = Math.ceil(pickedCount / slots)
            const need = batches * burnMs
            const left = end ? Date.parse(end) - now : NaN
            const tooLong = Number.isFinite(left) && need > left
            return (
              <p className={`mt-0.5 inline-flex items-center gap-1 text-xs tabular-nums ${tooLong ? 'text-red-300' : 'text-slate-400'}`}
                title={`${batches} burn${batches === 1 ? '' : 's'} of up to ${slots} miners, ${span(burnMs)} each`}>
                <Clock className="h-3.5 w-3.5" />{span(need)} to burn{tooLong ? ` · only ${span(Math.max(0, left))} left` : ''}
              </p>
            )
          })() : null}
        </div>
      </div>

      {/* your points now and your target (how many more you need), and what to burn: all, none, or just enough for the target */}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {/* very narrow: current and target side by side, points needed under them at full width */}
        <div className={`grid min-w-0 flex-1 gap-2 ${tiny ? 'grid-cols-2' : 'grid-cols-3'} ${narrow ? 'basis-full' : 'max-w-[600px]'}`}>
          {([['have', 'Current points'], ['want', 'Target points']] as const).map(([k, label]) => (
            <label key={k} className="block min-w-0 space-y-1 text-[11px] text-slate-400"><span className="block truncate">{label}</span>
              <span className="relative block">
                <CoinIcon cls="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2" />
                <input inputMode="numeric" value={goal[k] ? num(k === 'have' ? have : want) : ''} onChange={e => setGoal(k, e.target.value)} placeholder="0"
                  className="h-10 w-full rounded-xl border border-slate-700 bg-tint-0f0b17 pl-8 pr-2 text-sm text-white tabular-nums placeholder:text-slate-600 focus:border-purple-500 focus:outline-none" />
              </span>
            </label>
          ))}
          <div className={`min-w-0 space-y-1 text-[11px] text-slate-400 ${tiny ? 'col-span-2' : ''}`}>
            <span className="block truncate">Points needed</span>
            {/* green with a ✓ once the miners picked cover it (their total is the big number above) */}
            <p className={`flex h-10 items-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold tabular-nums ${want > 0 && have + picked >= want ? 'bg-emerald-500/10 text-emerald-200' : 'bg-white/5 text-slate-200'}`}
              title={want > 0 && need > 0 && have + picked < want ? `The miners picked are ${num(want - have - picked)} short` : undefined}>
              {!want ? <span className="font-normal text-slate-500">—</span> : <>
                <CoinIcon cls="h-4 w-4 shrink-0" /><span className="truncate">{need === 0 ? 'Reached' : num(need)}</span>
                {have + picked >= want && <span className="ml-auto">✓</span>}
              </>}
            </p>
          </div>
        </div>
        <div className={`flex items-center gap-2 ${narrow ? 'basis-full' : 'ml-auto'}`}>
          <span className="text-xs font-semibold text-slate-400">Burn:</span>
          <div className={`flex shrink-0 overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold ${tiny ? 'flex-1' : ''}`}>
            <button type="button" onClick={() => setBurn({})} aria-pressed={groups.length > 0 && pickedCount === 0 && !onTarget}
              className={`h-10 flex-1 whitespace-nowrap px-3 transition ${groups.length > 0 && pickedCount === 0 && !onTarget ? 'choice-on' : 'text-slate-400 hover:text-white'}`}>None</button>
            <button type="button" onClick={() => setBurn(Object.fromEntries(groups.map(g => [g.key, g.count])))} aria-pressed={groups.length > 0 && pickedCount === miners.length && !onTarget}
              className={`h-10 flex-1 whitespace-nowrap px-3 transition ${groups.length > 0 && pickedCount === miners.length && !onTarget ? 'choice-on' : 'text-slate-400 hover:text-white'}`}>All</button>
            <button type="button" onClick={() => targetBurn && setBurn(targetBurn.counts)} disabled={!targetBurn || !groups.length} aria-pressed={onTarget}
              title={want ? 'Pick just enough miners for your target points (in the order of the sort)' : 'Type your target points first'}
              className={`h-10 flex-1 whitespace-nowrap px-3 transition disabled:cursor-not-allowed disabled:opacity-40 ${onTarget ? 'choice-on' : 'text-slate-400 hover:text-white'}`}>Target</button>
          </div>
          {medium && sourceBox}
        </div>
      </div>

      {/* the miners: search, sort, picked only, and where they come from (a dropdown), on one line */}
      <div className="flex flex-wrap items-center gap-2">
        <div className={`relative min-w-[110px] flex-1 ${tiny ? 'basis-full' : 'basis-[110px]'} ${narrow ? '' : 'max-w-[16rem]'}`}>
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={e => { setQuery(e.target.value); setPage(1) }} placeholder="Search miners…"
            className="h-10 w-full rounded-xl border border-slate-700 bg-tint-0f0b17 pl-10 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none" />
          {query && <button type="button" onClick={() => { setQuery(''); setPage(1) }} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white" aria-label="Clear search"><X className="h-4 w-4" /></button>}
        </div>
        <label className={`relative flex items-center ${tiny ? 'w-full' : narrow ? 'shrink-0' : ''}`}>
          <select value={sort} onChange={e => { setSort(e.target.value as SortId); setPage(1) }} title="Sort"
            className={`h-10 ${tiny ? 'w-full' : narrow ? 'w-[170px]' : 'w-[180px]'} rounded-xl border border-slate-700 bg-tint-0f0b17 pl-3 pr-1 text-sm text-white focus:border-purple-500 focus:outline-none`}>
            {SORTS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
        <button type="button" onClick={() => { setPickedOnly(v => !v); setPage(1) }} aria-pressed={pickedOnly} title="Show only the miners set to burn"
          className={`inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-sm transition ${tiny ? 'w-full justify-center' : ''} ${pickedOnly ? 'border-purple-400/60 bg-purple-500/15 text-white' : 'border-slate-700 bg-tint-0f0b17 text-slate-300 hover:text-white'}`}>
          <ListChecks className="h-4 w-4" />Picked only
        </button>
        {/* where the miners come from: here, or (medium width) beside the burn buttons */}
        {!medium && (
          <div className={narrow ? 'flex w-full flex-wrap items-center gap-2' : 'ml-auto flex shrink-0 items-center gap-2'}>{sourceBox}</div>
        )}
      </div>

      <div ref={gridRef}>
      {groups.length > 0 ? (
        <div className="space-y-3">
          <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap: CARD_GAP }}>
            {shown.map(g => {
              const each = pointsOf(g)
              const n = burning(g)
              return (
                <div key={g.key} className={`flex flex-col items-center overflow-hidden rounded-lg border bg-tint-2b2541 pb-2.5 text-center transition ${n ? 'border-purple-400/50' : 'border-slate-700 opacity-50'}`}>
                  {/* its points in the top-left corner, how many you have in the top-right one (flush with the edges) */}
                  <span className="mb-1.5 flex w-full items-start justify-between gap-1">
                    <span className={`inline-flex items-center gap-1 rounded-br-lg px-2 py-1 text-[13px] font-bold tabular-nums ${g.isNew ? 'bg-red-500/25 text-red-200' : 'bg-slate-700/80 text-amber-200'}`} title={g.isNew ? 'Released during this event: no points' : 'Points each'}>
                      <CoinIcon cls="h-4 w-4" />{g.isNew ? 'New · 0' : num(each)}
                    </span>
                    {g.count > 1 && <span className="rounded-bl-lg bg-black/35 px-2 py-1 text-[13px] font-bold tabular-nums text-slate-100" title={`You have ${g.count}`}>×{g.count}</span>}
                  </span>
                  <span className="grid h-14 w-full place-items-center px-2">
                    {g.imageId
                      ? <span className="relative inline-block">
                          <img src={RC.minerImage(g.imageId)} alt="" loading="lazy" className="h-14 max-w-[120px] object-contain" style={{ imageRendering: 'pixelated' }} />
                          {g.rarity && <RarityCorner rarity={g.rarity} />}
                        </span>
                      : <Flame className="h-7 w-7 text-slate-600" />}
                  </span>
                  <p className="mt-1.5 w-full truncate px-2 text-sm font-semibold text-white" title={g.name}>{g.name}</p>
                  <p className="text-xs tabular-nums text-slate-400">{formatHashrate(g.power)}{g.bonus ? <> | <span className="text-cyan-300">+{g.bonus}%</span></> : null}</p>
                  {g.inRoom > 0 && <p className="text-[11px] text-sky-300">{g.inRoom} in room</p>}
                  <span className="mt-2"><NumberStepper value={n} min={0} max={g.count} size="md" label="Burn" onChange={v => setBurn(b => ({ ...b, [g.key]: v }))} /></span>
                </div>
              )
            })}
          </div>
          {!listed.length && <p className="text-xs text-slate-400">{pickedOnly && !pickedCount ? 'No miners are set to burn yet.' : query ? `No ${pickedOnly ? 'picked ' : ''}miner matches "${query}".` : 'No miners are set to burn yet.'}</p>}
          {pages > 1 && (
            <div className="space-y-1">
              <Pager first={pg} last={pg} pages={pages} onPage={setPage} />
              <p className="text-center text-[11px] tabular-nums text-slate-500">{(pg - 1) * PER_PAGE + 1}–{Math.min(pg * PER_PAGE, listed.length)} of {listed.length}</p>
            </div>
          )}
        </div>
      ) : (
        <button type="button" onClick={() => setSourceOpen(true)} className="w-full rounded-lg border border-dashed border-slate-700 py-8 text-sm text-slate-400 hover:border-purple-400/60 hover:text-white">
          Add your room and inventory to see what your miners are worth
        </button>
      )}
      </div>
    </div>
  )
}
