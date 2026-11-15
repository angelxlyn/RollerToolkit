import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import {
  ClipboardPaste, Sparkles, ArrowDownToLine, ArrowUpFromLine, AlertTriangle, Info,
  Plus, X, Target, RotateCcw, ChevronDown, Package, MousePointerClick, Zap, User, Eraser,
} from 'lucide-react'
import { Card }   from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { cn, RC } from '../../lib/utils'
import {
  parseRoomJson, parseInventoryText, currentLayout, placeAsInRoom, layoutFromRows, optimizeLayout,
  diffLayouts, formatHashrate, fillerRacks, powerBreakdown, extraFromRcPower, rackPositions, roomGridCols, visualSpot, tidyRacks, roomVisualRows, ROOM_VISUAL_COLS, LEVEL_NAMES, ROOM_RACK_SLOTS, ROOM_NUMBERS, ROOM_GRID_ROWS,
  type OwnedMiner, type RoomRack, type RackLayout, type MoveLine, type OptimizeResult, type ExtraPower, type Layout, type OptimizeGoal,
} from './optimizer'
import { UsernameFetch } from '../../components/UsernameFetch'
import type { RcUserLookup } from '../../lib/rcProfile'
import { LEAGUE_RANGES, LEAGUE_IMAGES, leagueMaxGh, leagueForPower } from '../../constants'
import type { Miner } from '../../types'

const LS_ROOM = 'roller_toolkit_optimizer_room'
const LS_INV  = 'roller_toolkit_optimizer_inventory'
const LS_LEAGUE = 'roller_toolkit_optimizer_league'
const LS_ROOMS = 'roller_toolkit_optimizer_rooms'
const LS_FILL = 'roller_toolkit_optimizer_fill_racks'
const LS_GOAL = 'roller_toolkit_optimizer_goal'

const GOALS: { id: OptimizeGoal; label: string; hint: string }[] = [
  { id: 'raw',   label: 'Raw power', hint: 'Most miner power; BP kept low (duplicates are fine).' },
  { id: 'bonus', label: 'Bonus %',   hint: 'Most bonus % (BP) from different miners, then the most power.' },
  { id: 'total', label: 'Total power', hint: 'Just reach the target: the most total power, raw or BP, whichever gets there.' },
]
// v2: games + every boost (temporary, hamster, exchange…), from a fetched profile
const LS_EXTRA = 'roller_toolkit_optimizer_boosts'
const LS_PROFILE_LEAGUE = 'roller_toolkit_optimizer_profile_league'
const LS_WORK = 'roller_toolkit_simulator_layout'
const LS_VIEW_ROOM = 'roller_toolkit_simulator_view_room'

/** '' = stay in the current league, 'none' = no limit, otherwise a league name */
type LeagueChoice = string

/** The simulated room: racks in order, and the miner ids on each shelf. */
interface Work { racks: RoomRack[]; rows: Record<string, string[][]> }
/** A simulated room tied to the paste it was made from (a new paste starts over). */
interface SavedWork { sig: string; work: Work; optimizedFor?: string | null }

const load = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage unavailable */ } }

/** Short fingerprint of the pasted text. */
function hashOf(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0
  return `${text.length}:${(h >>> 0).toString(36)}`
}

const cellsOf = (row: OwnedMiner[]) => row.reduce((s, m) => s + Math.min(2, m.cells), 0)

function workFromRows(racks: RoomRack[], rows: Map<string, OwnedMiner[][]>): Work {
  const out: Work['rows'] = {}
  for (const r of racks) out[r.id] = (rows.get(r.id) ?? Array.from({ length: r.rows }, () => [])).map(row => row.map(m => m.uid))
  return { racks, rows: out }
}

function workFromLayout(layout: Layout, keep: (r: RackLayout) => boolean, order: RoomRack[]): Work {
  const idx = new Map(order.map((r, i) => [r.id, i]))
  const kept = layout.racks.filter(keep).sort((a, b) => (idx.get(a.rack.id) ?? 0) - (idx.get(b.rack.id) ?? 0))
  return workFromRows(kept.map(r => r.rack), new Map(kept.map(r => [r.rack.id, r.rows])))
}

/** Work → miner rows, dropping ids that no longer exist and anything that doesn't fit. */
function materialize(work: Work, byUid: Map<string, OwnedMiner>): Map<string, OwnedMiner[][]> {
  const out = new Map<string, OwnedMiner[][]>()
  const seen = new Set<string>()
  for (const rack of work.racks) {
    const saved = work.rows[rack.id] ?? []
    out.set(rack.id, Array.from({ length: rack.rows }, (_, i) => {
      const row: OwnedMiner[] = []
      for (const uid of saved[i] ?? []) {
        const m = byUid.get(uid)
        if (!m || seen.has(uid) || cellsOf(row) + Math.min(2, m.cells) > 2) continue
        seen.add(uid); row.push(m)
      }
      return row
    }))
  }
  return out
}

function withoutMiner(work: Work, uid: string): Work {
  const rows: Work['rows'] = {}
  for (const [id, rs] of Object.entries(work.rows)) rows[id] = rs.map(r => r.filter(x => x !== uid))
  return { ...work, rows }
}

// ── Small pieces ──────────────────────────────

/** Collapsible "how to copy this manually" steps under a paste box. */
/** ⓘ icon beside a label; click it for the steps. */
function InfoTip({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-flex align-middle">
      <button
        type="button" onClick={() => setOpen(o => !o)} onBlur={() => setOpen(false)}
        title={title} aria-label={title} aria-expanded={open}
        className="p-0.5 rounded text-slate-500 hover:text-purple-300"
      >
        <Info className="h-3.5 w-3.5" />
      </button>
      {open && (
        <span className="absolute left-0 top-full mt-1 z-40 w-72 rounded-xl border border-slate-700 bg-[#1a1328] p-3 shadow-2xl text-left">
          <span className="block text-xs font-semibold text-slate-200 mb-1.5">{title}</span>
          <ol className="ml-4 list-decimal space-y-1 text-xs font-normal text-slate-400">{children}</ol>
        </span>
      )}
    </span>
  )
}

const LEVEL_BADGE = [
  null, // common: no badge
  { label: 'II',  cls: 'bg-[#4ade80] text-[#0b3d1d]' },
  { label: 'III', cls: 'bg-[#22d3ee] text-[#06363f]' },
  { label: 'IV',  cls: 'bg-[#e879f9] text-[#4a0b52]' },
  { label: 'V',   cls: 'bg-[#facc15] text-[#4a3a05]' },
  { label: 'VI',  cls: 'bg-[#f87171] text-[#4c0d0d]' },
  { label: 'VII', cls: 'bg-[#fda4af] text-[#4c0d1a]' },
]

/** Tries each picture URL in turn, then falls back to a name tile. */
function MinerPicture({ urls, name }: { urls: string[]; name: string }) {
  const [i, setI] = useState(0)
  if (i >= urls.length) {
    return (
      <div className="w-full h-full flex items-center justify-center rounded bg-slate-700/40 border border-slate-600/50">
        <span className="text-[9px] leading-tight text-slate-300 text-center px-1 line-clamp-2">{name}</span>
      </div>
    )
  }
  return (
    <img
      src={urls[i]} alt={name} loading="lazy" draggable={false}
      onError={() => setI(n => n + 1)}
      className="max-w-full max-h-full object-contain [image-rendering:pixelated] drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]"
    />
  )
}

function minerTitle(m: OwnedMiner, bpCounted: boolean, isNew: boolean) {
  const lvl = m.level != null && m.level > 0 ? ` · ${LEVEL_NAMES[m.level] ?? `Lv.${m.level + 1}`}` : ''
  const bp = m.bonus > 0 ? (bpCounted ? `${m.bonus}% BP` : `${m.bonus}% BP (duplicate, not counted again)`) : '0% BP'
  return `${m.name}${lvl}\n${formatHashrate(m.power)} · ${bp} · ${m.cells} cell${m.cells > 1 ? 's' : ''}${isNew ? '\nNew: from your inventory' : ''}`
}

function RoomMiner({ m, isNew, bpCounted, imageUrls, selected, onClick }: {
  m: OwnedMiner; isNew: boolean; bpCounted: boolean; imageUrls: string[]; selected: boolean; onClick: () => void
}) {
  const badge = m.level != null ? LEVEL_BADGE[m.level] : null
  return (
    <button
      type="button"
      onClick={onClick}
      title={minerTitle(m, bpCounted, isNew)}
      aria-pressed={selected}
      className={cn(
        'relative h-full flex items-end justify-center px-0.5 pb-[3px] rounded-md transition-shadow',
        m.cells >= 2 ? 'col-span-2' : 'col-span-1',
        isNew && 'bg-purple-500/15 ring-1 ring-purple-400/60',
        selected ? 'ring-2 ring-fuchsia-300 bg-fuchsia-400/20' : 'hover:ring-1 hover:ring-slate-400/60',
      )}
    >
      <MinerPicture urls={imageUrls} name={m.name} />
      {badge && <span className={cn('absolute top-0 left-0 px-1 rounded-[3px] text-[8px] font-bold leading-[12px] shadow', badge.cls)}>{badge.label}</span>}
      {isNew && <span className="absolute top-0 right-0 px-1 rounded-[3px] bg-purple-500 text-[7px] font-bold uppercase leading-[11px] text-white">new</span>}
    </button>
  )
}

function EmptySpot({ cells, target, onClick }: { cells: number; target: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={!target}
      onClick={onClick}
      aria-label="Place the selected miner here"
      className={cn(
        'h-full rounded-md transition-colors',
        cells >= 2 ? 'col-span-2' : 'col-span-1',
        target ? 'border border-dashed border-fuchsia-300/80 bg-fuchsia-400/10 hover:bg-fuchsia-400/25 cursor-pointer' : 'cursor-default',
      )}
    />
  )
}

/** Drawn rack, used when the rack picture can't be loaded or measured. */
function CssRackView({ layout, isNewMiner, bpCountedIds, imageFor, selected, onMinerClick, onSpotClick, onRemoveRack }: {
  layout: RackLayout
  isNewMiner: (m: OwnedMiner) => boolean
  bpCountedIds: Set<string>
  imageFor: (m: OwnedMiner) => string[]
  selected: OwnedMiner | null
  onMinerClick: (m: OwnedMiner) => void
  onSpotClick: (row: number) => void
  onRemoveRack: () => void
}) {
  const { rack, rows } = layout
  return (
    <div
      className="group/rack w-full max-w-[104px] min-w-0"
      title={`${rack.name}${rack.bonus > 0 ? ` · +${rack.bonus}% rack bonus` : ''}${rack.assumed ? ' · new rack for an empty slot' : ''}`}
    >
      <div className="relative px-[7px] pt-1 pb-[6px]">
        <div className="absolute left-0 top-0 bottom-0 w-[5px] rounded-sm bg-gradient-to-r from-slate-300 via-slate-400 to-slate-600 shadow-[1px_0_2px_rgba(0,0,0,0.5)]" />
        <div className="absolute right-0 top-0 bottom-0 w-[5px] rounded-sm bg-gradient-to-r from-slate-500 via-slate-400 to-slate-300 shadow-[-1px_0_2px_rgba(0,0,0,0.5)]" />
        {rack.bonus > 0 && (
          <span className="absolute -top-2 left-1 z-10 px-1 rounded bg-purple-500 text-[8px] font-bold text-white leading-[12px]">+{rack.bonus}%</span>
        )}
        <button
          type="button"
          onClick={onRemoveRack}
          title="Remove this rack (its miners go back to inventory)"
          aria-label={`Remove ${rack.name}`}
          className="absolute -top-2 -right-1 z-10 h-4 w-4 rounded-full bg-slate-800 border border-slate-600 text-slate-400 hover:text-red-300 hover:border-red-400 flex items-center justify-center opacity-0 group-hover/rack:opacity-100 focus:opacity-100 transition-opacity"
        >
          <X className="h-2.5 w-2.5" />
        </button>
        {rows.map((row, i) => {
          const free = 2 - cellsOf(row)
          const fits = !!selected && !row.some(m => m.uid === selected.uid) && Math.min(2, selected.cells) <= free
          return (
            <div key={i} className="relative">
              <div className="grid grid-cols-2 gap-[2px] h-[34px]">
                {row.map(m => (
                  <RoomMiner
                    key={m.uid} m={m} isNew={isNewMiner(m)} bpCounted={bpCountedIds.has(m.uid)} imageUrls={imageFor(m)}
                    selected={selected?.uid === m.uid} onClick={() => onMinerClick(m)}
                  />
                ))}
                {free > 0 && <EmptySpot cells={free} target={fits} onClick={() => onSpotClick(i)} />}
              </div>
              <div className="h-[5px] -mx-[7px] rounded-[1px] bg-gradient-to-b from-slate-400 to-slate-600 shadow-[0_2px_3px_rgba(0,0,0,0.55)]" />
            </div>
          )
        })}
      </div>
      <div className="mt-1.5 text-center">
        <p className="text-[11px] font-mono text-purple-300 leading-tight">{formatHashrate(layout.rawPower)}</p>
        <p className="text-[10px] text-slate-500 leading-tight truncate">
          {rack.name}{rack.assumed && <span className="italic text-fuchsia-300/80"> · new</span>}
        </p>
      </div>
    </div>
  )
}

// ── Racks drawn with RollerCoin's own pictures ──

/** Shelf geometry of a rack picture, in its own pixels. */
interface RackGeo {
  bars: number[]   // top y of each shelf bar, top to bottom
  x0: number       // left x of the shelf bars
  w: number        // shelf bar width
  h: number        // picture height
}
// Regular Rack 8 (126×100): 4 shelf bars 9px thick, 23px apart, 61px wide
const DEFAULT_RACK_GEO: RackGeo = { bars: [11, 34, 57, 80], x0: 33, w: 61, h: 100 }
const REGULAR_RACK_ID = '5a4e4aca032ecc8ffe42ed81'
// Miner pictures share a 126×100 canvas: a 2-cell miner is ~101px wide and stands on y≈72
const MINER_CANVAS = { w: 126, h: 100, twoCellW: 101, foot: 72 }

const geoCache = new Map<string, Promise<RackGeo | null>>()

/** Find the shelf bars in a rack picture: rows that are opaque across most of the rack's width. */
function measureRack(url: string): Promise<RackGeo | null> {
  let p = geoCache.get(url)
  if (p) return p
  p = new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onerror = () => resolve(null)
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = img.naturalWidth; c.height = img.naturalHeight
        const ctx = c.getContext('2d')
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0)
        const d = ctx.getImageData(0, 0, c.width, c.height).data
        const opaque = (x: number, y: number) => d[(y * c.width + x) * 4 + 3] > 20
        const counts = Array.from({ length: c.height }, (_, y) => {
          let n = 0; for (let x = 0; x < c.width; x++) if (opaque(x, y)) n++
          return n
        })
        const max = Math.max(...counts)
        if (max < 10) return resolve(null)
        const groups: { start: number; end: number }[] = []
        counts.forEach((n, y) => {
          if (n < max * 0.6) return
          const last = groups[groups.length - 1]
          if (last && last.end === y - 1) last.end = y; else groups.push({ start: y, end: y })
        })
        if (groups.length < 1) return resolve(null)
        const mid = Math.round((groups[0].start + groups[0].end) / 2)
        let x0 = -1, x1 = -1
        for (let x = 0; x < c.width; x++) if (opaque(x, mid)) { if (x0 < 0) x0 = x; x1 = x }
        resolve({ bars: groups.map(g => g.start), x0, w: x1 - x0 + 1, h: c.height })
      } catch { resolve(null) } // picture not readable (CORS): fall back to the drawn rack
    }
    img.src = url
  })
  geoCache.set(url, p)
  return p
}

function rackPictureId(rack: RoomRack) {
  if (rack.imageId) return rack.imageId
  return rack.name === 'Regular Rack 8' && rack.rows === 4 ? REGULAR_RACK_ID : null
}

/** Geometry for this rack's picture; null means "draw the rack instead". */
function useRackGeo(rack: RoomRack): { url: string; geo: RackGeo } | null {
  const id = rackPictureId(rack)
  const url = id ? RC.rackImage(id) : null
  const [state, setState] = useState<{ url: string; geo: RackGeo | null } | null>(null)
  useEffect(() => {
    if (!url) return
    let live = true
    measureRack(url).then(geo => { if (live) setState({ url, geo }) })
    return () => { live = false }
  }, [url])
  if (!url) return null
  if (state?.url === url) return state.geo && state.geo.bars.length >= rack.rows ? { url, geo: state.geo } : null
  // still loading: the regular rack's shape avoids a jump for the common case
  return id === REGULAR_RACK_ID ? { url, geo: DEFAULT_RACK_GEO } : null
}

function RoomRackView(props: {
  layout: RackLayout
  isNewMiner: (m: OwnedMiner) => boolean
  bpCountedIds: Set<string>
  imageFor: (m: OwnedMiner) => string[]
  selected: OwnedMiner | null
  onMinerClick: (m: OwnedMiner) => void
  onSpotClick: (row: number) => void
  onRemoveRack: () => void
}) {
  const pic = useRackGeo(props.layout.rack)
  const [broken, setBroken] = useState(false)
  if (!pic || broken) return <CssRackView {...props} />
  const { layout, isNewMiner, bpCountedIds, imageFor, selected, onMinerClick, onSpotClick, onRemoveRack } = props
  const { rack, rows } = layout
  const { geo, url } = pic
  const pitch = geo.bars.length > 1 ? geo.bars[1] - geo.bars[0] : 23
  const padX = 3
  const padTop = Math.max(0, pitch - geo.bars[0]) + 6 // room for the top miner above the rack
  const widthU = geo.w + padX * 2
  const heightU = padTop + geo.h
  // everything below is in "u" = one rack-picture pixel, scaled so the rack fills the column
  const U = (n: number) => `calc(var(--u) * ${n})`
  // a 2-cell miner is ~80% of the shelf width, as in the game, so it fits between shelves
  const minerScale = (geo.w * 0.8) / MINER_CANVAS.twoCellW // miner pixels → rack pixels
  const cellW = geo.w / 2

  return (
    <div
      className="group/rack w-full max-w-[104px] min-w-0"
      style={{ containerType: 'inline-size' }}
      title={`${rack.name}${rack.bonus > 0 ? ` · +${rack.bonus}% rack bonus` : ''}${rack.assumed ? ' · new rack for an empty slot' : ''}`}
    >
      <div className="relative" style={{ '--u': `calc(100cqw / ${widthU})`, height: U(heightU) } as CSSProperties}>
        <img
          src={url} alt="" draggable={false} onError={() => setBroken(true)}
          className="absolute max-w-none pointer-events-none select-none [image-rendering:pixelated]"
          style={{ left: U(padX - geo.x0), top: U(padTop), height: U(geo.h) }}
        />
        {rack.bonus > 0 && (
          <span className="absolute z-20 px-1 rounded bg-purple-500 text-[8px] font-bold text-white leading-[12px]" style={{ left: 0, top: U(padTop - 4) }}>+{rack.bonus}%</span>
        )}
        <button
          type="button"
          onClick={onRemoveRack}
          title="Remove this rack (its miners go back to inventory)"
          aria-label={`Remove ${rack.name}`}
          className="absolute z-30 right-0 h-4 w-4 rounded-full bg-slate-800 border border-slate-600 text-slate-400 hover:text-red-300 hover:border-red-400 flex items-center justify-center opacity-0 group-hover/rack:opacity-100 focus:opacity-100 transition-opacity"
          style={{ top: U(Math.max(0, padTop - 6)) }}
        >
          <X className="h-2.5 w-2.5" />
        </button>

        {rows.map((row, i) => {
          const barTop = padTop + geo.bars[i]
          const slotTop = barTop - pitch
          let cell = 0
          const free = 2 - cellsOf(row)
          const fits = !!selected && !row.some(m => m.uid === selected.uid) && Math.min(2, selected.cells) <= free
          return (
            <div key={i} className="contents">
              {row.map(m => {
                const cells = Math.min(2, m.cells)
                const left = padX + cell * cellW
                cell += cells
                const isNew = isNewMiner(m)
                const isSel = selected?.uid === m.uid
                const badge = m.level != null ? LEVEL_BADGE[m.level] : null
                // corner of the miner picture itself (it is narrower than its spot)
                const inset = (cells * cellW - (cells >= 2 ? 0.8 : 0.4) * geo.w) / 2
                return (
                  <button
                    key={m.uid}
                    type="button"
                    onClick={() => onMinerClick(m)}
                    title={minerTitle(m, bpCountedIds.has(m.uid), isNew)}
                    aria-pressed={isSel}
                    className={cn(
                      'absolute rounded-md transition-shadow',
                      isNew && 'bg-purple-500/10 ring-1 ring-purple-400/60',
                      isSel ? 'z-10 ring-2 ring-fuchsia-300 bg-fuchsia-400/15' : 'hover:ring-1 hover:ring-slate-300/50',
                    )}
                    style={{ left: U(left), top: U(slotTop), width: U(cells * cellW), height: U(pitch) }}
                  >
                    <MinerSprite
                      urls={imageFor(m)} name={m.name}
                      style={{
                        width: U(MINER_CANVAS.w * minerScale),
                        height: U(MINER_CANVAS.h * minerScale),
                        top: U(pitch + 1 - MINER_CANVAS.foot * minerScale),
                      }}
                    />
                    {badge && (
                      <span className={cn('absolute z-10 px-1 rounded-[3px] text-[8px] font-bold leading-[12px] shadow', badge.cls)} style={{ left: U(inset - 1), top: U(0) }}>
                        {badge.label}
                      </span>
                    )}
                    {isNew && (
                      <span className="absolute z-10 px-1 rounded-[3px] bg-purple-500 text-[7px] font-bold uppercase leading-[11px] text-white" style={{ right: U(inset - 1), top: U(0) }}>new</span>
                    )}
                  </button>
                )
              })}
              {free > 0 && (
                <button
                  type="button"
                  disabled={!fits}
                  onClick={() => onSpotClick(i)}
                  aria-label="Place the selected miner here"
                  className={cn(
                    'absolute rounded-md transition-colors',
                    fits ? 'z-10 border border-dashed border-fuchsia-300/80 bg-fuchsia-400/10 hover:bg-fuchsia-400/25 cursor-pointer' : 'cursor-default',
                  )}
                  style={{ left: U(padX + (2 - free) * cellW), top: U(slotTop + 2), width: U(free * cellW), height: U(pitch - 3) }}
                />
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-1 text-center">
        <p className="text-[11px] font-mono text-purple-300 leading-tight">{formatHashrate(layout.rawPower)}</p>
        <p className="text-[10px] text-slate-500 leading-tight truncate">
          {rack.name}{rack.assumed && <span className="italic text-fuchsia-300/80"> · new</span>}
        </p>
      </div>
    </div>
  )
}

/** A miner picture at the game's scale, standing on its shelf; falls back to a name tile. */
function MinerSprite({ urls, name, style }: { urls: string[]; name: string; style: CSSProperties }) {
  const [i, setI] = useState(0)
  if (i >= urls.length) {
    return (
      <span className="absolute inset-0.5 flex items-center justify-center rounded bg-slate-700/60 border border-slate-600/60">
        <span className="text-[9px] leading-tight text-slate-200 text-center px-1 line-clamp-2">{name}</span>
      </span>
    )
  }
  return (
    <img
      src={urls[i]} alt={name} loading="lazy" draggable={false}
      onError={() => setI(n => n + 1)}
      className="absolute left-1/2 -translate-x-1/2 max-w-none pointer-events-none [image-rendering:pixelated]"
      style={style}
    />
  )
}

const CELL_CHOICES = [4, 6, 8, 10, 12]

/** An empty spot in the room. Click it to put a rack there. */
function EmptyRackSlot({ onAdd, style }: { onAdd: (cells: number, bonus: number) => void; style?: CSSProperties }) {
  const [open, setOpen] = useState(false)
  const [cells, setCells] = useState(8)
  const [bonus, setBonus] = useState('0')
  if (!open) {
    return (
      <button
        type="button"
        style={style}
        onClick={() => setOpen(true)}
        title="Empty rack spot: click to add a rack"
        className="group/slot w-full max-w-[104px] min-h-[110px] h-full rounded-lg border border-dashed border-slate-700/60 bg-black/10 text-slate-600 hover:text-purple-300 hover:border-purple-500/60 hover:bg-purple-500/5 flex flex-col items-center justify-center gap-1 text-[11px] transition-colors"
      >
        <Plus className="h-5 w-5 opacity-40 group-hover/slot:opacity-100" />
        <span className="opacity-0 group-hover/slot:opacity-100">Add rack</span>
      </button>
    )
  }
  return (
    <div style={style} className="w-full max-w-[150px] min-w-[130px] z-10 self-start rounded-xl border border-purple-500/40 bg-slate-900/90 p-2.5 space-y-2 text-xs">
      <p className="text-[11px] font-semibold text-slate-300">New rack</p>
      <label className="flex items-center justify-between gap-2 text-slate-400">
        Cells
        <select value={cells} onChange={e => setCells(+e.target.value)} className="bg-[#0f0b17] border border-slate-700 rounded-md px-1 py-0.5 text-white">
          {CELL_CHOICES.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label className="flex items-center justify-between gap-2 text-slate-400">
        Bonus %
        <input
          type="number" min={0} step="any" value={bonus} onChange={e => setBonus(e.target.value)}
          className="w-14 bg-[#0f0b17] border border-slate-700 rounded-md px-1.5 py-0.5 text-white"
        />
      </label>
      <div className="flex gap-1.5">
        <Button size="sm" className="flex-1 !px-2" onClick={() => { onAdd(cells, Math.max(0, Number(bonus) || 0)); setOpen(false) }}>Add</Button>
        <Button size="sm" variant="ghost" className="!px-2" onClick={() => setOpen(false)} aria-label="Cancel"><X className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  )
}

function MoveList({ title, icon, lines, tone }: { title: string; icon: ReactNode; lines: MoveLine[]; tone: 'in' | 'out' }) {
  if (lines.length === 0) return null
  return (
    <div>
      <div className="flex items-center gap-1.5 mb-1.5">
        {icon}
        <h4 className={cn('text-xs font-semibold', tone === 'in' ? 'text-purple-300' : 'text-slate-300')}>{title}</h4>
      </div>
      <ul className="space-y-1">
        {lines.map(l => (
          <li key={`${l.name}-${l.power}-${l.cells}`} className="flex items-center justify-between gap-2 text-[11px] rounded-md bg-slate-800/40 px-2 py-1">
            <span className="text-white truncate"><b className="font-mono">{l.count}×</b> {l.name}{l.bonus > 0 && <span className="text-slate-500"> · {l.bonus}%</span>}</span>
            <span className="font-mono text-slate-400 shrink-0">{formatHashrate(l.power)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** One inventory line: same miner + rarity grouped. */
interface InvGroup { key: string; first: OwnedMiner; count: number }

// ── Main ──────────────────────────────────────

export function RoomOptimizer({ dbMiners, dbRacks }: { dbMiners: Miner[]; dbRacks: { name: string; bonus: number; slots: number }[] }) {
  const [roomText, setRoomText] = useState(() => load(LS_ROOM))
  const [invText,  setInvText]  = useState(() => load(LS_INV))
  const [league,   setLeague]   = useState<LeagueChoice>(() => load(LS_LEAGUE))
  // null = not chosen yet: use the rooms the room data says you own
  const [activeRoomsPref, setActiveRooms] = useState<number[] | null>(() => {
    try { const v = JSON.parse(load(LS_ROOMS) || 'null'); return Array.isArray(v) ? v : null } catch { return null }
  })
  const [fillEmpty, setFillEmpty] = useState(() => load(LS_FILL) !== 'false')
  const [goal, setGoal] = useState<OptimizeGoal>(() => {
    const g = load(LS_GOAL); return g === 'bonus' || g === 'total' ? g : 'raw'
  })
  const [changesOpen, setChangesOpen] = useState(false)
  // Games + temporary power from a username fetch (null when the room was pasted by hand)
  const [extra, setExtra] = useState<ExtraPower | null>(() => {
    try { const v = JSON.parse(load(LS_EXTRA) || 'null'); return v && typeof v.games === 'number' ? v : null } catch { return null }
  })
  // League RollerCoin itself reports for a fetched profile (it can lag the live power)
  const [profileLeague, setProfileLeague] = useState<string | null>(() => load(LS_PROFILE_LEAGUE) || null)
  const [saved, setSaved] = useState<SavedWork | null>(() => {
    try { const v = JSON.parse(load(LS_WORK) || 'null'); return v && v.sig && v.work?.racks ? v : null } catch { return null }
  })
  const [pasteOpen, setPasteOpen] = useState(() => !(load(LS_ROOM) || load(LS_INV)))
  // Automatic = fetch the room by username, Manual = paste the room data
  const [inputMode, setInputModeState] = useState<'auto' | 'manual'>(() => (load('roller_toolkit_optimizer_input_mode') === 'manual' ? 'manual' : 'auto'))
  const setInputMode = (m: 'auto' | 'manual') => { setInputModeState(m); save('roller_toolkit_optimizer_input_mode', m); setPasteOpen(true) }
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [viewRoomPref, setViewRoom] = useState<number>(() => Number(load(LS_VIEW_ROOM)) || 1)

  useEffect(() => { save(LS_ROOM, roomText) }, [roomText])
  useEffect(() => { save(LS_INV, invText) }, [invText])
  useEffect(() => { save(LS_LEAGUE, league) }, [league])
  useEffect(() => { save(LS_ROOMS, activeRoomsPref ? JSON.stringify(activeRoomsPref) : '') }, [activeRoomsPref])
  useEffect(() => { save(LS_FILL, String(fillEmpty)) }, [fillEmpty])
  useEffect(() => { save(LS_GOAL, goal) }, [goal])
  useEffect(() => { save(LS_EXTRA, extra ? JSON.stringify(extra) : '') }, [extra])
  useEffect(() => { save(LS_PROFILE_LEAGUE, profileLeague ?? '') }, [profileLeague])
  useEffect(() => { save(LS_WORK, saved ? JSON.stringify(saved) : '') }, [saved])
  useEffect(() => { save(LS_VIEW_ROOM, String(viewRoomPref)) }, [viewRoomPref])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelectedUid(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const applyProfile = (data: RcUserLookup) => {
    setRoomText(JSON.stringify(data.room))
    // Boosts = everything in RollerCoin's total that isn't league power
    // (league power = miners x (1 + BP%) + rack bonus; games get BP too)
    setExtra(extraFromRcPower(data.power))
    const title = data.profile.leagueTitle?.toLowerCase()
    setProfileLeague(LEAGUE_RANGES.find(l => l.name.toLowerCase() === title)?.name ?? null)
    setActiveRooms(null) // use the rooms this player owns
  }

  // Miner pictures: the pasted miner image first, then the database match by name
  const dbIdByName = useMemo(() => new Map(dbMiners.map(d => [d.name.toLowerCase().replace(/[^a-z0-9]/g, ''), d.id])), [dbMiners])
  // Picture name of each miner model seen in the room data, for inventory miners pasted as text
  const fileByName = useMemo(() => {
    const map = new Map<string, string>()
    try {
      const r = parseRoomJson(roomText, dbRacks)
      for (const m of r.miners) if (m.imageId) map.set(m.name.toLowerCase().replace(/[^a-z0-9]/g, ''), m.imageId)
    } catch { /* no room yet */ }
    return map
  }, [roomText, dbRacks])
  const imageFor = (m: OwnedMiner) => {
    const norm = m.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    // RollerCoin's picture name follows the miner name ("Night's Shade" -> nights_shade)
    const guess = m.name.toLowerCase().replace(/['’.!&]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
    const ids = [m.imageId, fileByName.get(norm), dbIdByName.get(norm), guess].filter(Boolean) as string[]
    return [...new Set(ids)].flatMap(id => [RC.minerImage(id), RC.minerImagePng(id)])
  }

  // 1. Read the paste (as you type, no button)
  const sig = useMemo(() => hashOf(`${roomText}\u0000${invText}`), [roomText, invText])
  const input = useMemo(() => {
    const warnings: string[] = []
    let room = { miners: [] as OwnedMiner[], racks: [] as RoomRack[], ownedRooms: undefined as number[] | undefined }
    let inventory: OwnedMiner[] = []
    let error: string | null = null
    if (roomText.trim()) {
      try {
        const r = parseRoomJson(roomText, dbRacks)
        room = { miners: r.miners, racks: r.racks, ownedRooms: r.ownedRooms }; warnings.push(...r.warnings)
      } catch (e: any) { error = `Room data: ${e.message}` }
    }
    if (invText.trim()) {
      const r = parseInventoryText(invText, dbMiners)
      inventory = r.miners; warnings.push(...r.warnings)
      if (r.miners.length === 0) warnings.push('No miners were recognised in the inventory text.')
    }
    const all = [...room.miners, ...inventory]
    return {
      room, inventory, all, warnings, error,
      byUid: new Map(all.map(m => [m.uid, m])),
      original: currentLayout(room.racks, room.miners),
      originalUids: new Set(room.miners.filter(m => m.rackId).map(m => m.uid)),
      dbFilled: inventory.filter(m => m.fromDatabase).length,
    }
  }, [roomText, invText, dbMiners, dbRacks])

  const rooms = useMemo(
    () => [...(activeRoomsPref ?? input.room.ownedRooms ?? [1])].sort((a, b) => a - b),
    [activeRoomsPref, input.room.ownedRooms],
  )

  // Only one room is shown at a time, like the game
  const viewRoom = rooms.includes(viewRoomPref) ? viewRoomPref : rooms[0] ?? 1

  /** Your room as it is now, limited to the rooms that are turned on. */
  const baseline = useMemo((): Work => {
    const racks = rooms.flatMap(n => input.room.racks.filter(r => (r.room ?? 1) === n).slice(0, ROOM_RACK_SLOTS[n]))
    return workFromRows(racks, placeAsInRoom(racks, input.room.miners))
  }, [rooms, input])

  const work: Work = saved && saved.sig === sig ? saved.work : baseline
  const optimizedFor = saved && saved.sig === sig ? saved.optimizedFor ?? null : null
  const setWork = (w: Work, opt: string | null = null) => setSaved({ sig, work: w, optimizedFor: opt })

  // 2. The simulated room
  const layout = useMemo(
    () => layoutFromRows(work.racks, materialize(work, input.byUid), input.all),
    [work, input],
  )
  const bpCountedIds = useMemo(() => {
    const seen = new Set<string>(); const ids = new Set<string>()
    for (const r of layout.racks) for (const row of r.rows) for (const m of row) {
      if (!seen.has(m.key)) { seen.add(m.key); ids.add(m.uid) }
    }
    return ids
  }, [layout])
  const moves = useMemo(() => diffLayouts(input.original, layout), [input.original, layout])
  const originalRackIds = useMemo(() => new Set(input.room.racks.map(r => r.id)), [input.room.racks])
  const newRacks = work.racks.filter(r => !originalRackIds.has(r.id))
  const removedRacks = input.room.racks.filter(r => !work.racks.some(w => w.id === r.id))
  const isNewMiner = (m: OwnedMiner) => !input.originalUids.has(m.uid)

  const inventoryGroups = useMemo(() => {
    const map = new Map<string, InvGroup>()
    for (const m of layout.unplaced) {
      const k = `${m.key}|${m.cells}`
      const g = map.get(k)
      if (g) g.count++; else map.set(k, { key: k, first: m, count: 1 })
    }
    return [...map.values()].sort((a, b) => b.first.power - a.first.power)
  }, [layout.unplaced])

  // League power = room math only; total = RollerCoin's total moved by the changes
  const power = powerBreakdown(layout, input.original, extra)
  const basePower = powerBreakdown(input.original, input.original, extra)

  // League
  const currentLeague = (extra && profileLeague)
    ? profileLeague
    : input.original.totalPower > 0 ? leagueForPower(input.original.totalPower) : null
  const targetLeague = league === 'none' ? null : (league || currentLeague)
  const capGh = targetLeague ? leagueMaxGh(targetLeague) : Infinity
  const overCap = Number.isFinite(capGh) && power.league > capGh
  const capPct = Number.isFinite(capGh) ? Math.min(100, (power.league / capGh) * 100) : null
  const gain = layout.rawPower - input.original.rawPower
  const totalGain = power.total - basePower.total

  // Selection + manual moves
  const selected = selectedUid ? input.byUid.get(selectedUid) ?? null : null
  const selectedPlaced = !!selected && layout.placed.some(m => m.uid === selected.uid)

  const placeSelected = (rackId: string, rowIdx: number) => {
    if (!selected) return
    const next = withoutMiner(work, selected.uid)
    const rows = next.rows[rackId].map((r, i) => (i === rowIdx ? [...r, selected.uid] : r))
    setWork({ ...next, rows: { ...next.rows, [rackId]: rows } })
    setSelectedUid(null)
  }
  const removeSelected = () => {
    if (!selected) return
    setWork(withoutMiner(work, selected.uid))
    setSelectedUid(null)
  }
  const removeRack = (id: string) => {
    const rows = { ...work.rows }; delete rows[id]
    setWork({ racks: work.racks.filter(r => r.id !== id), rows })
  }
  const addRack = (room: number, cells: number, bonus: number, pos: { x: number; y: number }) => {
    const rack: RoomRack = {
      id: `added_${room}_${Date.now()}`,
      name: cells === 8 && bonus === 0 ? 'Regular Rack 8' : `Rack ${cells}${bonus ? ` +${bonus}%` : ''}`,
      rows: cells / 2, bonus, room, pos,
    }
    // keep each room's racks together, in room order
    const at = work.racks.findIndex(r => (r.room ?? 1) > room)
    const racks = at < 0 ? [...work.racks, rack] : [...work.racks.slice(0, at), rack, ...work.racks.slice(at)]
    setWork({ racks, rows: { ...work.rows, [rack.id]: Array.from({ length: rack.rows }, () => []) } })
  }
  const toggleRoom = (n: number) => {
    const on = rooms.includes(n)
    const nextRooms = on ? rooms.filter(x => x !== n) : [...rooms, n].sort((a, b) => a - b)
    setActiveRooms(nextRooms)
    if (!on) setViewRoom(n) // show the room you just turned on
    if (on) {
      // the room's miners go back to inventory
      const racks = work.racks.filter(r => (r.room ?? 1) !== n)
      setWork({ racks, rows: Object.fromEntries(racks.map(r => [r.id, work.rows[r.id]])) })
    } else {
      // bring back your own racks in that room, with the miners that aren't placed elsewhere
      const own = input.room.racks.filter(r => (r.room ?? 1) === n).slice(0, ROOM_RACK_SLOTS[n])
      const placed = new Set(layout.placed.map(m => m.uid))
      const back = workFromRows(own, placeAsInRoom(own, input.room.miners.filter(m => !placed.has(m.uid))))
      const racks = [...work.racks, ...back.racks].sort((a, b) => (a.room ?? 1) - (b.room ?? 1))
      setWork({ racks, rows: { ...work.rows, ...back.rows } })
    }
    setSelectedUid(null)
  }

  // 3. Optimize (heavy: runs in a worker)
  const optimize = () => {
    const racks = [...work.racks, ...(fillEmpty ? rooms.flatMap(n => fillerRacks(n, work.racks)) : [])]
    if (racks.length === 0 || input.all.length === 0) return
    setBusy(true); setSelectedUid(null)
    const job = { id: Date.now(), racks, miners: input.all, capGh, goal }
    const label = `${GOALS.find(g => g.id === goal)?.label.toLowerCase()} · ${targetLeague ?? 'no limit'}`
    const done = (r: OptimizeResult) => {
      // keep your own racks; new racks only where the optimizer put miners
      const tidy = { ...r, racks: tidyRacks(r.racks, racks) } // reading order: top-left first
      setWork(workFromLayout(tidy, x => !x.rack.assumed || x.rows.some(row => row.length > 0), racks), label)
      setBusy(false)
    }
    try {
      const worker = new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e) => { worker.terminate(); if (e.data.result) done(e.data.result); else setBusy(false) }
      worker.onerror = () => { worker.terminate(); done(optimizeLayout(job.racks, job.miners, job.capGh, job.goal)) }
      worker.postMessage(job)
    } catch {
      setTimeout(() => done(optimizeLayout(job.racks, job.miners, job.capGh, job.goal)), 0)
    }
  }
  const resetToRoom = () => { setSaved(null); setSelectedUid(null) }
  const changed = moves.place.length + moves.remove.length + newRacks.length + removedRacks.length > 0
  const hasData = input.all.length > 0 || work.racks.length > 0

  const clearAll = () => {
    setRoomText(''); setInvText(''); setExtra(null); setProfileLeague(null); setSaved(null); setSelectedUid(null); setPasteOpen(true)
  }

  // ── Render ──
  // single-line boxes (paste fills them); same height as the username box
  const pasteCls = 'w-full h-[42px] min-h-[42px] bg-[#0f0b17] border border-slate-700 rounded-xl text-xs font-mono text-slate-200 px-3 py-[12px] leading-[16px] focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600 placeholder:font-sans'
  const labelCls = 'flex items-center gap-1 text-sm font-semibold text-slate-300 mb-1.5'
  const pasteCard = (
    <Card padding="none" className="lg:col-start-1">
      {/* Automatic (username) or Manual (paste); folds into one slim bar */}
      <div className="flex flex-wrap items-center gap-3 px-3 py-2">
        <div role="tablist" aria-label="How to load your room" className="inline-flex gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800">
          {([['auto', 'Automatic', 'username', User], ['manual', 'Manual', 'paste', ClipboardPaste]] as const).map(([id, label, hint, Icon]) => (
            <button
              key={id} type="button" role="tab" aria-selected={inputMode === id}
              onClick={() => setInputMode(id)}
              className={cn('flex items-center gap-2 px-3 py-1 rounded-lg text-sm font-medium transition-all border',
                inputMode === id ? 'bg-purple-500/20 text-white border-purple-400/50' : 'text-slate-400 hover:text-white border-transparent')}
            >
              <Icon className="h-4 w-4" />{label}
              <span className="hidden sm:inline text-[11px] text-slate-500">({hint})</span>
            </button>
          ))}
        </div>
        {hasData && (
          <span className="text-xs text-slate-500 truncate">
            {input.room.miners.length} in room · {input.inventory.length} in inventory
          </span>
        )}
        <div className="ml-auto flex items-center gap-1">
          {(roomText || invText) && (
            <button type="button" onClick={clearAll} title="Clear all" className="p-1.5 rounded-lg text-slate-500 hover:text-red-300 hover:bg-slate-800">
              <Eraser className="h-4 w-4" />
            </button>
          )}
          <button
            type="button" onClick={() => setPasteOpen(o => !o)} aria-expanded={pasteOpen}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800" title={pasteOpen ? 'Collapse' : 'Expand'}
          >
            <ChevronDown className={cn('h-4 w-4 transition-transform', pasteOpen && 'rotate-180')} />
          </button>
        </div>
      </div>

      {pasteOpen && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-4 pb-4 pt-1 items-start">
          {inputMode === 'auto' ? (
            <div>
              <p className={labelCls}>Username</p>
              <UsernameFetch
                onLoaded={d => { applyProfile(d); setPasteOpen(false) }}
                fallbackHint="You can paste the room data in Manual instead."
              />
            </div>
          ) : (
            <div>
              <p className={labelCls}>
                Room data
                <InfoTip title="How to copy your room data">
                  <li>Open <b>rollercoin.com/p/&lt;your username&gt;</b> (logging in is not needed).</li>
                  <li>Press <b>F12</b> → <b>Network</b> → <b>Fetch/XHR</b>, type <b>room-config</b> in the Filter box, then refresh the page.</li>
                  <li>Click the <b>room-config/…</b> request → <b>Response</b> → select all, copy and paste it here.</li>
                </InfoTip>
              </p>
              <textarea
                value={roomText}
                onChange={e => { setRoomText(e.target.value); setExtra(null); setProfileLeague(null) }}
                placeholder="Paste the room-config response"
                spellCheck={false} rows={1}
                className={pasteCls}
              />
            </div>
          )}
          <div>
            <p className={labelCls}>
              Inventory miners
              <InfoTip title="How to copy your inventory">
                <li>Inventories aren't public, so paste yours here.</li>
                <li>Easiest: on rollercoin.com open <b>Storage → Inventory → Miners</b>, select the miner list text and paste it.</li>
                <li>Exact data: press <b>F12</b> → <b>Network</b> → <b>Fetch/XHR</b>, filter <b>inventory</b>, click <b>Miners</b>, then copy the <b>Response</b> of <b>storage/inventory/miners…</b>.</li>
                <li>Only copy the <b>Response</b>. Never share the request headers: they contain your login token.</li>
              </InfoTip>
            </p>
            <textarea
              value={invText}
              onChange={e => setInvText(e.target.value)}
              placeholder="Paste your inventory miners"
              spellCheck={false} rows={1}
              className={pasteCls}
            />
          </div>
        </div>
      )}

      {(input.error || input.warnings.length > 0 || input.dbFilled > 0) && (
        <div className="px-4 pb-3 space-y-1 text-xs">
          {input.error && <p className="text-amber-300 flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{input.error}</p>}
          {input.dbFilled > 0 && (
            <p className="text-slate-400 flex items-start gap-1.5"><Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />{input.dbFilled} inventory miner(s) had no power in the paste and used the miner database.</p>
          )}
          {input.warnings.map((w, i) => (
            <p key={i} className="text-amber-300/90 flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{w}</p>
          ))}
        </div>
      )}
    </Card>
  )

  const panel = (
    <aside className="lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-0 lg:max-h-[calc(100vh-9rem)] lg:overflow-y-auto space-y-4 lg:pr-1">
      <Card padding="sm" className="space-y-3">
        <label className="block">
          <span className="text-[11px] font-semibold text-slate-400 flex items-center gap-1"><Target className="h-3.5 w-3.5" /> Target league</span>
          <select
            value={league}
            onChange={e => setLeague(e.target.value)}
            className="mt-1 w-full bg-[#0f0b17] border border-slate-700 rounded-lg text-sm text-white px-2.5 py-1.5 focus:outline-none focus:border-purple-500"
          >
            <option value="">Stay in my league{currentLeague ? ` (${currentLeague})` : ''}</option>
            {LEAGUE_RANGES.map((l, i) => {
              const next = LEAGUE_RANGES[i + 1]
              return <option key={l.name} value={l.name}>{l.name} · max {next ? formatHashrate(next.minGh - 1) : 'no limit'}</option>
            })}
            <option value="none">No limit (highest raw power)</option>
          </select>
        </label>
        {targetLeague && capPct != null && (
          <div>
            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
              <div className={cn('h-full rounded-full', overCap ? 'bg-red-500' : 'bg-gradient-to-r from-purple-600 to-fuchsia-400')} style={{ width: `${capPct}%` }} />
            </div>
            <p className={cn('text-[11px] mt-1', overCap ? 'text-red-300' : 'text-slate-500')}>
              {overCap
                ? `${formatHashrate(power.league - capGh)} over the ${targetLeague} limit`
                : `${formatHashrate(capGh - power.league)} left in ${targetLeague}`}
            </p>
          </div>
        )}

        <div>
          <p className="text-[11px] font-semibold text-slate-400 mb-1">Rooms you have <span className="font-normal text-slate-500">(click to turn on/off)</span></p>
          <div className="flex gap-1.5">
            {ROOM_NUMBERS.map(n => {
              const on = rooms.includes(n)
              return (
                <button
                  key={n} type="button" aria-pressed={on}
                  title={`Room ${n} · ${ROOM_RACK_SLOTS[n]} rack slots · click to turn ${on ? 'off' : 'on'}`}
                  onClick={() => toggleRoom(n)}
                  className={cn(
                    'h-9 flex-1 rounded-lg border font-display font-bold transition-all',
                    on ? 'bg-purple-500/25 border-purple-400/70 text-white shadow-[0_0_10px_rgba(168,85,247,0.3)]'
                       : 'bg-slate-900/50 border-slate-700 text-slate-500 hover:text-slate-300 hover:border-slate-500',
                  )}
                >{n}</button>
              )
            })}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-semibold text-slate-400 mb-1">Optimize for</p>
          <div role="radiogroup" aria-label="Optimize for" className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-900/60 border border-slate-700/60">
            {GOALS.map(g => (
              <button
                key={g.id} type="button" role="radio" aria-checked={goal === g.id}
                onClick={() => setGoal(g.id)} title={g.hint}
                className={cn(
                  'rounded-md px-1.5 py-1.5 text-xs font-semibold transition-colors',
                  goal === g.id ? 'bg-purple-500 text-white shadow' : 'text-slate-400 hover:text-white',
                )}
              >{g.label}</button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 mt-1">{GOALS.find(g => g.id === goal)?.hint}</p>
        </div>
        <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer select-none">
          <input type="checkbox" checked={fillEmpty} onChange={e => setFillEmpty(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-purple-500" />
          <span>Use empty rack slots <span className="text-slate-500">(adds Regular Rack 8s where needed; unused ones are dropped)</span></span>
        </label>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={optimize} loading={busy} icon={<Sparkles className="h-4 w-4" />} disabled={!hasData || input.all.length === 0}>
            {busy ? 'Optimizing…' : 'Optimize'}
          </Button>
          <Button variant="outline" onClick={resetToRoom} disabled={!changed && !optimizedFor} icon={<RotateCcw className="h-4 w-4" />} title="Back to your room as it is now">
            Reset
          </Button>
        </div>
        {optimizedFor && <p className="text-[11px] text-emerald-400/90">Optimized for {optimizedFor}. Edit anything in the room to try it yourself.</p>}
      </Card>

      {changed && (
        <Card padding="sm" className="space-y-3">
          <button
            type="button" onClick={() => setChangesOpen(o => !o)} aria-expanded={changesOpen}
            className="w-full flex items-center gap-2 text-left"
          >
            <h3 className="font-display font-semibold text-white text-sm">Changes vs your room</h3>
            <span className="text-[11px] text-slate-500 truncate">
              {[
                moves.place.length && `+${moves.place.reduce((n, l) => n + l.count, 0)} on`,
                moves.remove.length && `−${moves.remove.reduce((n, l) => n + l.count, 0)} off`,
                newRacks.length && `${newRacks.length} new rack${newRacks.length > 1 ? 's' : ''}`,
                removedRacks.length && `${removedRacks.length} rack${removedRacks.length > 1 ? 's' : ''} down`,
              ].filter(Boolean).join(' · ')}
            </span>
            <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform', changesOpen && 'rotate-180')} />
          </button>
          {changesOpen && <>
          {newRacks.length > 0 && (
            <p className="text-[11px] text-fuchsia-300 flex items-center gap-1.5">
              <Plus className="h-3.5 w-3.5" />Place {newRacks.length} new rack{newRacks.length > 1 ? 's' : ''}{newRacks.every(r => r.name === 'Regular Rack 8') ? ' (Regular Rack 8)' : ''}
            </p>
          )}
          {removedRacks.length > 0 && (
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5"><X className="h-3.5 w-3.5" />Take down {removedRacks.length} rack{removedRacks.length > 1 ? 's' : ''}</p>
          )}
          <MoveList title="Put on racks" tone="in" icon={<ArrowDownToLine className="h-3.5 w-3.5 text-purple-400" />} lines={moves.place} />
          <MoveList title="Take off (to inventory)" tone="out" icon={<ArrowUpFromLine className="h-3.5 w-3.5 text-slate-400" />} lines={moves.remove} />
          </>}
        </Card>
      )}

      <Card padding="sm">
        <div className="flex items-center gap-2 mb-2">
          <Package className="h-4 w-4 text-purple-400" />
          <h3 className="font-display font-semibold text-white text-sm">Inventory</h3>
          <span className="ml-auto text-[11px] text-slate-500">{layout.unplaced.length} miner{layout.unplaced.length === 1 ? '' : 's'}</span>
        </div>
        {inventoryGroups.length === 0 ? (
          <p className="text-xs text-slate-500">{input.all.length ? 'Every miner is on a rack.' : 'Paste your inventory to see it here.'}</p>
        ) : (
          <>
            <p className="text-[11px] text-slate-500 mb-2">Click a miner, then an empty spot in the room to place it.</p>
            <ul className="space-y-1 max-h-[45vh] overflow-y-auto pr-1">
              {inventoryGroups.map(g => {
                const m = g.first
                const isSel = selected && !selectedPlaced && `${selected.key}|${selected.cells}` === g.key
                return (
                  <li key={g.key}>
                    <button
                      type="button"
                      onClick={() => setSelectedUid(isSel ? null : m.uid)}
                      aria-pressed={!!isSel}
                      className={cn(
                        'w-full flex items-center gap-2 rounded-md px-2 py-1 text-left border transition-colors',
                        isSel ? 'border-fuchsia-300/70 bg-fuchsia-400/15' : 'border-transparent bg-slate-800/40 hover:bg-slate-800/80',
                      )}
                    >
                      <span className="h-6 w-8 shrink-0 flex items-center justify-center"><MinerPicture urls={imageFor(m)} name="" /></span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] text-white truncate">
                          {g.count > 1 && <b className="font-mono">{g.count}× </b>}{m.name}
                          {m.level != null && m.level > 0 && <span className="text-slate-500"> · {LEVEL_NAMES[m.level]}</span>}
                        </span>
                        <span className="block text-[10px] font-mono text-slate-400 truncate">
                          {formatHashrate(m.power)} · <span className={m.bonus > 0 ? 'text-fuchsia-300' : ''}>{m.bonus}%</span> · {m.cells}c
                          {m.source === 'room' && <span className="font-sans text-slate-500"> · was in room</span>}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </>
        )}
      </Card>
    </aside>
  )

  // Total (as in the game) = league power + boosts; only league power counts for leagues
  const totalPower = power.total
  const boostPower = totalPower - power.league
  const boostParts = ([
    ['Games', power.games], ['Temporary', power.temp], ['Hamster', power.hamster], ['Freon', power.freon],
    ['Other', power.other], ['Decrease', -power.decrease],
  ] as const).filter(([, v]) => Math.abs(v) >= 1)
  const boostText = boostParts.map(([k, v]) => `${k} ${v < 0 ? '−' : ''}${formatHashrate(Math.abs(v))}`).join(' · ')
  const roomLeague = changed ? leagueForPower(power.league) : (currentLeague ?? leagueForPower(power.league))
  const leagueImage = (LEAGUE_IMAGES as Record<string, string>)[roomLeague.toUpperCase()]
  const cols = roomGridCols(viewRoom)          // logical slots per row (RollerCoin's data)
  const vCols = ROOM_VISUAL_COLS                // as drawn in the game
  const vRows = roomVisualRows(viewRoom)
  const viewRacks = layout.racks.filter(r => (r.rack.room ?? 1) === viewRoom)
  const positions = rackPositions(viewRoom, work.racks)
  const rackAt = new Map(viewRacks.map(r => {
    const p = positions.get(r.rack.id)
    return [p ? `${p.x},${p.y}` : r.rack.id, r] as const
  }))
  const roomPower = (n: number) => layout.racks.filter(r => (r.rack.room ?? 1) === n).reduce((sum, r) => sum + r.rawPower, 0)

  const roomCard = (
    <Card padding="none" className="lg:col-start-1 lg:row-start-2 min-w-0 overflow-hidden">
      {/* My power (like the top of the game screen) */}
      <div className="p-3 sm:p-4 border-b border-slate-700/50 bg-gradient-to-r from-[#1c1733] via-[#16122a] to-[#120e20]">
        <div className="inline-flex max-w-full items-center gap-3 rounded-xl border border-cyan-400/40 bg-[#1f2038]/90 pl-2 pr-4 py-2 shadow-[0_0_16px_rgba(34,211,238,0.12)]">
          <div className="h-12 w-12 shrink-0 flex items-center justify-center">
            {leagueImage
              ? <img src={leagueImage} alt={roomLeague} title={roomLeague} className="max-h-full max-w-full [image-rendering:pixelated]" />
              : <Zap className="h-7 w-7 text-purple-300" />}
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-sm tracking-wider uppercase text-purple-200">My power</p>
            <p className="text-sm text-slate-300 whitespace-nowrap" title={boostPower > 0 ? 'Total power, as in the game, including boosts that don\'t count for leagues' : undefined}>
              Total: <b className="text-white">{formatHashrate(totalPower)}</b>
              {changed && Math.abs(totalGain) >= 1 && (
                <span className={totalGain > 0 ? 'text-emerald-400' : 'text-red-400'}> ({totalGain > 0 ? '+' : '−'}{formatHashrate(Math.abs(totalGain))})</span>
              )}
              <span className="text-slate-600 mx-1.5">|</span>
              Bonus: <b className="text-white">+{power.bpPercent.toFixed(2)}%</b>
            </p>
            <p
              className="text-[11px] text-slate-300 truncate"
              title={`League power counts only miners, their bonus % and rack bonus.${boostText ? ` Boosts don't count: ${boostText}.` : ''}`}
            >
              League power <b className="font-mono text-purple-200">{formatHashrate(power.league)}</b>{' · '}{roomLeague}
            </p>
            {boostParts.length > 0 && (
              <p className="text-[11px] text-slate-500 truncate" title={`Not counted for leagues: ${boostText}`}>
                Boosts {formatHashrate(boostPower)}: {boostText}
              </p>
            )}
            <p className="text-[11px] text-slate-400 truncate">
              Miners {formatHashrate(power.raw)}
              {changed && gain !== 0 && (
                <span className={gain > 0 ? 'text-emerald-400' : 'text-red-400'}> ({gain > 0 ? '+' : '−'}{formatHashrate(Math.abs(gain))} vs your room)</span>
              )}
            </p>
          </div>
        </div>
      </div>

      {/* Room numbers */}
      <div className="flex flex-wrap items-center gap-2 px-3 sm:px-4 py-3 border-b border-slate-700/50 bg-[#151126]">
        <span className="font-display font-semibold text-slate-400 mr-1">Rooms:</span>
        <div role="tablist" aria-label="Rooms" className="flex gap-2">
          {ROOM_NUMBERS.map(n => {
            const on = rooms.includes(n)
            const active = on && n === viewRoom
            return (
              <button
                key={n} type="button" role="tab" aria-selected={active} disabled={!on}
                onClick={() => { setViewRoom(n); setSelectedUid(null) }}
                title={on ? `Room ${n} · ${formatHashrate(roomPower(n))}` : `Room ${n} is off. Turn it on in the panel.`}
                className={cn(
                  'h-10 w-11 rounded-lg border-2 font-display font-bold text-base transition-all',
                  active
                    ? 'bg-slate-600/70 border-slate-300/70 text-white shadow-[inset_0_-3px_0_rgba(0,0,0,0.35)]'
                    : on
                      ? 'bg-slate-800/60 border-slate-600 text-slate-300 hover:border-slate-400 hover:text-white'
                      : 'bg-slate-900/40 border-slate-800 text-slate-700 cursor-not-allowed',
                )}
              >{n}</button>
            )
          })}
        </div>
        {rooms.length > 0 && (
          <span className="ml-auto text-xs text-slate-500">
            {viewRacks.length}/{ROOM_RACK_SLOTS[viewRoom]} racks · <span className="font-mono text-purple-300">{formatHashrate(roomPower(viewRoom))}</span>
          </span>
        )}
      </div>

      {selected && (
        <div role="status" className="fixed z-50 bottom-20 left-1/2 -translate-x-1/2 w-max max-w-[calc(100vw-1.5rem)] flex flex-wrap items-center gap-2 rounded-xl border border-fuchsia-400/50 bg-[#1d1230]/95 backdrop-blur px-3 py-2 text-xs shadow-[0_8px_30px_rgba(0,0,0,0.6)]">
          <MousePointerClick className="h-4 w-4 text-fuchsia-300 shrink-0" />
          <span className="text-white font-medium">{selected.name}</span>
          <span className="font-mono text-slate-300">{formatHashrate(selected.power)} · {selected.bonus}% · {selected.cells} cell{selected.cells > 1 ? 's' : ''}</span>
          <span className="text-slate-400">→ click a highlighted spot to {selectedPlaced ? 'move' : 'place'} it</span>
          <span className="ml-auto flex gap-1.5">
            {selectedPlaced && <Button size="sm" variant="outline" onClick={removeSelected} icon={<ArrowUpFromLine className="h-3.5 w-3.5" />}>To inventory</Button>}
            <Button size="sm" variant="ghost" onClick={() => setSelectedUid(null)}>Cancel</Button>
          </span>
        </div>
      )}

      {/* The room */}
      <div className="p-3 sm:p-5 overflow-x-auto bg-[radial-gradient(ellipse_at_top,rgba(124,58,237,0.10),transparent_60%)]">
        {!hasData ? (
          <p className="text-sm text-slate-400 py-10 text-center">Fetch or paste your room and inventory to start.</p>
        ) : rooms.length === 0 ? (
          <p className="text-sm text-slate-400 py-10 text-center">Turn on at least one room in the panel.</p>
        ) : (
          <>
            <p className="text-[11px] text-slate-500 mb-4">
              Click a miner to move or remove it · <span className="text-purple-300">new</span> = from inventory · click an empty spot to add a rack · hover for details
            </p>
            <div
              className="grid gap-x-2 sm:gap-x-3 gap-y-4 w-full mx-auto items-start justify-items-center"
              // drawn like the game: 8 racks wide; room 1 = 8 + 4, rooms 2-4 = 4 + 8 + 6
              style={{
                gridTemplateColumns: `repeat(${vCols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${vRows}, auto)`,
                maxWidth: vCols * 104 + (vCols - 1) * 12,
                minWidth: vCols * 70 + (vCols - 1) * 8,
              }}
            >
              {Array.from({ length: ROOM_GRID_ROWS * cols }, (_, i) => {
                const x = i % cols, y = Math.floor(i / cols)
                const v = visualSpot(viewRoom, x, y)
                if (!v) return null
                const spot = { gridColumn: v.col + 1, gridRow: v.row + 1 }
                const r = rackAt.get(`${x},${y}`)
                if (!r) return <EmptyRackSlot key={`${viewRoom}-${x}-${y}`} style={spot} onAdd={(c, b) => addRack(viewRoom, c, b, { x, y })} />
                return (
                  <div key={r.rack.id} style={spot} className="w-full flex justify-center">
                    <RoomRackView
                      layout={r} isNewMiner={isNewMiner} bpCountedIds={bpCountedIds} imageFor={imageFor}
                      selected={selected}
                      onMinerClick={m => setSelectedUid(selectedUid === m.uid ? null : m.uid)}
                      onSpotClick={row => placeSelected(r.rack.id, row)}
                      onRemoveRack={() => removeRack(r.rack.id)}
                    />
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </Card>
  )

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-[auto_1fr] gap-5 items-start">
      {pasteCard}
      {roomCard}
      {panel}
    </div>
  )
}
