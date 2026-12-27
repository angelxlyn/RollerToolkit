import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { InfoTip } from '../../components/InfoTip'
import { RarityIcon, RarityCorner } from '../../components/RarityIcon'
import {
  ClipboardPaste, Sparkles, ArrowDownToLine, ArrowUpFromLine, AlertTriangle, Info,
  Plus, X, Target, RotateCcw, Undo2, Redo2, ChevronDown, ChevronUp, Package, MousePointerClick, Zap, User, Eraser, Pencil, Check, Search, Image as ImageIcon,
} from 'lucide-react'
import { Card }   from '../../components/ui/Card'
import { Button } from '../../components/ui/Button'
import { cn, RC } from '../../lib/utils'
import {
  parseRoomJson, parseInventoryText, matchToRoom, parseHashrate, currentLayout, placeAsInRoom, layoutFromRows, optimizeLayout,
  diffLayouts, formatHashrate, fillerRacks, powerBreakdown, extraFromRcPower, rackPositions, roomGridCols, visualSpot, tidyRacks, roomVisualRows, ROOM_VISUAL_COLS, LEVEL_NAMES, ROOM_RACK_SLOTS, ROOM_NUMBERS, ROOM_GRID_ROWS,
  freeRackSpots, setSetCatalog, minerSetOf, findDbRack, rackSetOf, logicalSpot, dragIsMiner, type RoomDrag,
  type SetCatalog,
  type OwnedMiner, type RoomRack, type RackLayout, type MoveLine, type OptimizeResult, type ExtraPower, type Layout, type OptimizeGoal, type DbRack,
} from './optimizer'
import { RoomStage, type StageRack, type StageDrag, type MinerSpot } from './RoomStage'
import { RoomInventory } from './RoomInventory'
import { useTouchDrag } from './touchDrag'
import { useRoomAppearances, APPEARANCE_FOLDERS, DEFAULT_APPEARANCE } from '../../lib/roomAppearances'
import { UsernameFetch } from '../../components/UsernameFetch'
import { ErrorState } from '../../components/ui/ErrorState'
import type { RcUserLookup } from '../../lib/rcProfile'
import { useLeagues } from '../../hooks/useLeagues'
import { leagueForPower, leagueImageUrl, maxLeaguePowerGh } from '../../lib/leagues'
import type { Miner } from '../../types'
import { supabase } from '../../lib/supabase'
import { LOCAL_ADMIN, localRows } from '../../lib/localAdmin'

const LS_ROOM = 'rollertoolkit_optimizer_room'
const LS_INV  = 'rollertoolkit_optimizer_inventory'
const LS_INV_RACKS = 'rollertoolkit_optimizer_inventory_racks'
// your own changes to the pasted inventory (added copies, removed items), for the paste they were made on
const LS_INV_EDITS = 'rollertoolkit_optimizer_inventory_edits'
interface InvEdits { sig: string; miners: OwnedMiner[]; racks: RoomRack[]; removed: string[] }
const newUid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const LS_LEAGUE = 'rollertoolkit_optimizer_league'
const LS_ROOMS = 'rollertoolkit_optimizer_rooms'
const LS_GOAL = 'rollertoolkit_optimizer_goal'

const GOALS: { id: OptimizeGoal; label: string; hint: string }[] = [
  { id: 'raw',   label: 'Miner power', hint: 'Most miner power; BP kept low (duplicates are fine).' },
  { id: 'bonus', label: 'Bonus',   hint: 'Most bonus % (BP) from different miners, then the most power.' },
  { id: 'total', label: 'Default', hint: 'Just reach the target: the most total power, raw or BP, whichever gets there.' },
]
// v2: games + every boost (temporary, hamster, exchange…), from a fetched profile
const LS_EXTRA = 'rollertoolkit_optimizer_boosts'
const LS_PROFILE_LEAGUE = 'rollertoolkit_optimizer_profile_league'
const LS_WORK = 'rollertoolkit_simulator_layout'
const LS_VIEW_ROOM = 'rollertoolkit_simulator_view_room'
const LS_BG = 'rollertoolkit_room_bg'   // '' = the room's own look
const RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal'] as const

/** '' = stay in the current league, 'none' = no limit, otherwise a league name */
type LeagueChoice = string

/** The simulated room: racks in order, the miner ids on each shelf, and miners added from the database. */
// extra: miners added from the database; spare: racks taken out of the room (back in the inventory)
interface Work { racks: RoomRack[]; rows: Record<string, string[][]>; extra?: OwnedMiner[]; spare?: RoomRack[] }
/** A simulated room tied to the paste it was made from (a new paste starts over). */
interface SavedWork { sig: string; work: Work; optimizedFor?: string | null }

const load = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage unavailable */ } }

/** "+12.3 Eh/s" under a power line when arranging the room changed it */
function Delta({ now, was }: { now: number; was: number }) {
  const d = now - was
  if (Math.abs(d) < Math.max(1, Math.abs(was) * 1e-6)) return null
  return <span className={cn('block text-[10px] font-normal', d > 0 ? 'text-emerald-400' : 'text-red-400')}>{d > 0 ? '+' : '−'}{formatHashrate(Math.abs(d))}</span>
}

/** "+2.70%" under a bonus % when arranging the room changed it */
function PctDelta({ now, was }: { now: number; was: number }) {
  const d = now - was
  if (Math.abs(d) < 0.005) return null
  return <span className={cn('block text-[10px] font-normal', d > 0 ? 'text-emerald-400' : 'text-red-400')}>{d > 0 ? '+' : '−'}{Math.abs(d).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%</span>
}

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

const minerRarity = (m: OwnedMiner) => m.level != null ? LEVEL_NAMES[m.level]?.toLowerCase() : null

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
  const bp = m.bonus > 0 ? (bpCounted ? `${m.bonus}% BP` : `${m.bonus}% BP`) : '0% BP'
  return `${m.name}${lvl}\n${formatHashrate(m.power)} · ${bp} ${isNew ? '\nNew: from your inventory' : ''}`
}

function RoomMiner({ m, isNew, bpCounted, imageUrls, selected, onClick }: {
  m: OwnedMiner; isNew: boolean; bpCounted: boolean; imageUrls: string[]; selected: boolean; onClick: () => void
}) {
  const rarity = minerRarity(m)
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
      {rarity && <RarityCorner rarity={rarity} />}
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
                const rarity = minerRarity(m)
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
                    {rarity && (
                      <span className="absolute z-10 drop-shadow" style={{ left: U(inset - 1), top: U(0) }}>
                        <RarityIcon rarity={rarity} size={12} />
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

const CELL_CHOICES = [6, 8]   // RollerCoin racks hold 6 or 8 cells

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
        <select value={cells} onChange={e => setCells(+e.target.value)} className="bg-tint-0f0b17 border border-slate-700 rounded-md px-1 py-0.5 text-white">
          {CELL_CHOICES.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
      <label className="flex items-center justify-between gap-2 text-slate-400">
        Bonus %
        <input
          type="number" min={0} step="any" value={bonus} onChange={e => setBonus(e.target.value)}
          className="w-14 bg-tint-0f0b17 border border-slate-700 rounded-md px-1.5 py-0.5 text-white"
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
interface InvGroup {
  key: string; first: OwnedMiner; count: number
  // inventory edits: how many of these are your added copies, how many the paste had, whether one can be taken away
  added?: number; was?: number; canRemove?: boolean
  uids?: string[]; gone?: string[]   // the copies listed (not in the room), and the pasted ones you removed
}

// ── Main ──────────────────────────────────────

/** Target league: a list with each league's badge and its max power lined up on the right */
function LeaguePicker({ value, onChange, options, currentLeague, disabled, noLimitHint }: {
  value: string; onChange: (v: string) => void; disabled?: boolean; currentLeague: string | null | undefined
  /** what "No limit" goes for: follows Optimize for */
  noLimitHint: string
  options: { name: string; icon: string | null; maxGh: number }[]
}) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown); document.addEventListener('keydown', onKey)
    // show the chosen league
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'center' })
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  const iconOf = (name: string | null | undefined) => options.find(o => o.name.toUpperCase() === name?.toUpperCase())?.icon ?? null
  // "20.000 Eh/s" → "20 Eh/s" (keeps real decimals like 2.800 → 2.8), so the names have more room
  const max = (gh: number) => (Number.isFinite(gh) ? formatHashrate(gh).replace(/(\.\d*?)0+(?=\s)/, '$1').replace(/\.(?=\s)/, '') : 'no limit')
  const row = (v: string, icon: string | null, label: React.ReactNode, right: React.ReactNode) => (
    <button key={v} type="button" role="option" aria-selected={value === v} onClick={() => { onChange(v); setOpen(false) }}
      className={cn('grid w-full grid-cols-[22px_minmax(0,1fr)_auto] items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition',
        value === v ? 'bg-purple-500/20 text-white' : 'text-slate-200 hover:bg-white/5')}>
      {icon ? <img src={icon} alt="" className="h-5 w-5 object-contain" /> : <span />}
      <span className="truncate">{label}</span>
      <span className="text-xs tabular-nums text-slate-400">{right}</span>
    </button>
  )
  const chosen = options.find(o => o.name === value)
  return (
    <div ref={box} className="relative mt-1">
      <button type="button" disabled={disabled} onClick={() => setOpen(o => !o)} aria-haspopup="listbox" aria-expanded={open}
        className="flex w-full items-center gap-2 rounded-lg border border-slate-700 bg-tint-0f0b17 px-2.5 py-1.5 text-left text-sm text-white focus:border-purple-500 focus:outline-none disabled:opacity-50">
        {value === '' ? (
          <>{iconOf(currentLeague) && <img src={iconOf(currentLeague)!} alt="" className="h-5 w-5 object-contain" />}<span className="truncate">{currentLeague ? `Stay in ${currentLeague}` : 'Stay in my league'}</span></>
        ) : value === 'none' ? <><span className="truncate">No limit</span><span className="ml-auto shrink-0 text-xs text-slate-400">{noLimitHint}</span></> : (
          <>{chosen?.icon && <img src={chosen.icon} alt="" className="h-5 w-5 object-contain" />}<span className="truncate">{value}</span>
            {chosen && <span className="ml-auto shrink-0 text-xs tabular-nums text-slate-400">max {max(chosen.maxGh)}</span>}</>
        )}
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition', value === 'none' || chosen ? '' : 'ml-auto', open && 'rotate-180')} />
      </button>
      {open && (
        <div ref={list} role="listbox" className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-xl border border-slate-700 bg-tint-1a1328 p-1 shadow-2xl [scrollbar-width:thin]">
          {row('', iconOf(currentLeague), currentLeague ? `Stay in ${currentLeague}` : 'Stay in my league', '')}
          {options.map(o => row(o.name, o.icon, o.name, `max ${max(o.maxGh)}`))}
          {row('none', null, 'No limit', noLimitHint)}
        </div>
      )}
    </div>
  )
}

export function RoomOptimizer({ dbMiners, dbRacks, setCatalog = null }: { dbMiners: Miner[]; dbRacks: DbRack[]; setCatalog?: SetCatalog | null }) {
  // every layout below counts set bonuses from this (the optimizer's worker gets it with its job)
  setSetCatalog(setCatalog)
  const { leagues, loading: leaguesLoading, error: leaguesError, refetch: refetchLeagues } = useLeagues()
  const leagueByName = useMemo(() => new Map(leagues.map(item => [item.name.toUpperCase(), item])), [leagues])
  const pendingProfileLeagueRef = useRef<string | null>(null)
  const [roomText, setRoomText] = useState(() => load(LS_ROOM))
  const [invText,  setInvText]  = useState(() => load(LS_INV))
  const [rackText, setRackText] = useState(() => load(LS_INV_RACKS))
  const [invEditsRaw, setInvEditsRaw] = useState<InvEdits | null>(() => {
    try { return JSON.parse(localStorage.getItem(LS_INV_EDITS) ?? 'null') } catch { return null }
  })
  const [league,   setLeague]   = useState<LeagueChoice>(() => load(LS_LEAGUE))
  // null = not chosen yet: use the rooms the room data says you own
  const [activeRoomsPref, setActiveRooms] = useState<number[] | null>(() => {
    try { const v = JSON.parse(load(LS_ROOMS) || 'null'); return Array.isArray(v) ? v : null } catch { return null }
  })
  const [goal, setGoal] = useState<OptimizeGoal>(() => {
    const g = load(LS_GOAL); return g === 'bonus' || g === 'total' ? g : 'raw'
  })
  // the Changes card: which list is open (none until you click one)
  const [changesView, setChangesView] = useState<'added' | 'removed' | 'racks' | null>(null)
  // "Optimized for …" / "Already optimized": shown for a few seconds
  const [optNote, setOptNote] = useState<string | null>(null)
  const optTimer = useRef<number | undefined>(undefined)
  const flashOpt = (msg: string) => { setOptNote(msg); window.clearTimeout(optTimer.current); optTimer.current = window.setTimeout(() => setOptNote(null), 4000) }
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
  const [inputMode, setInputModeState] = useState<'auto' | 'manual'>(() => (load('rollertoolkit_optimizer_input_mode') === 'manual' ? 'manual' : 'auto'))
  const setInputMode = (m: 'auto' | 'manual') => { setInputModeState(m); save('rollertoolkit_optimizer_input_mode', m); setPasteOpen(true) }
  const [selectedUid, setSelectedUid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [viewRoomPref, setViewRoom] = useState<number>(() => Number(load(LS_VIEW_ROOM)) || 1)
  // the room can only be changed in edit mode: click a miner in the room to take it off, an item to add it
  const [editing, setEditing] = useState(false)
  // three columns only when the simulator's own window is wide enough
  // wide: three columns; medium: two (room | controls and power); narrow: one, with a summary line on top
  const [mode, setMode] = useState<'wide' | 'medium' | 'narrow'>('narrow')
  const wide = mode === 'wide'
  const [powerOpen, setPowerOpen] = useState(false)
  // narrow: whether the summary bar is stuck to the top (scrolled down) or still in its place at the top of the page.
  // A marker just above it goes out of view once it sticks; then the details open over the page instead of in line
  const [stuck, setStuck] = useState(false)
  const stuckObs = useRef<IntersectionObserver | null>(null)
  const stickMarker = useCallback((el: HTMLDivElement | null) => {
    stuckObs.current?.disconnect()
    if (!el) return
    stuckObs.current = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting))
    stuckObs.current.observe(el)
  }, [])
  const [settingsOpen, setSettingsOpenState] = useState(() => { try { return localStorage.getItem('rollertoolkit_optimizer_settings_open') !== '0' } catch { return true } })
  const setSettingsOpen = (f: (o: boolean) => boolean) => setSettingsOpenState(o => { const n = f(o); try { localStorage.setItem('rollertoolkit_optimizer_settings_open', n ? '1' : '0') } catch { /* ignore */ } return n })
  const layoutObs = useRef<ResizeObserver | null>(null)
  // the side columns are at most as tall as the window's scroll area and scroll on their own,
  // so the bottom of a column (e.g. Changes) is reachable without scrolling the whole page
  const [availH, setAvailH] = useState<number | null>(null)
  const layoutRef = useCallback((el: HTMLDivElement | null) => {
    layoutObs.current?.disconnect()
    if (!el) return
    let scroller: HTMLElement | null = el.parentElement
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement
    // the scroll area's height without its padding, so the page itself never needs to scroll
    const measure = () => {
      if (!scroller) return setAvailH(window.innerHeight)
      const cs = getComputedStyle(scroller)
      setAvailH(scroller.clientHeight - (parseFloat(cs.paddingTop) || 0) - (parseFloat(cs.paddingBottom) || 0))
    }
    layoutObs.current = new ResizeObserver(([e]) => { const w = e.contentRect.width; setMode(w >= 1150 ? 'wide' : w >= 800 ? 'medium' : 'narrow'); measure() })
    layoutObs.current.observe(el)
    if (scroller) layoutObs.current.observe(scroller)
    measure()
  }, [])
  // wide: the three columns fill the window and each scrolls on its own, so scrolling one never moves the others
  const fill = wide && availH ? Math.max(400, availH) : null
  const colStyle = fill ? { height: fill, overflowY: 'auto' as const } : undefined
  // side columns always keep room for their scrollbar, so both are the same width whether they scroll or not
  const sideStyle = fill ? { ...colStyle, scrollbarGutter: 'stable' as const } : undefined
  // freon and hamster % the player typed (RollerCoin doesn't always send the hamster boost)
  const [freonPctText, setFreonPctText] = useState(() => load('rollertoolkit_optimizer_freon_pct'))
  const [hamsterPctText, setHamsterPctText] = useState(() => load('rollertoolkit_optimizer_hamster_pct'))
  const [exchangePctText, setExchangePctText] = useState(() => load('rollertoolkit_optimizer_exchange_pct'))
  useEffect(() => { save('rollertoolkit_optimizer_exchange_pct', exchangePctText) }, [exchangePctText])
  useEffect(() => { save('rollertoolkit_optimizer_freon_pct', freonPctText) }, [freonPctText])
  useEffect(() => { save('rollertoolkit_optimizer_hamster_pct', hamsterPctText) }, [hamsterPctText])
  // games power typed by hand (without a fetched room): "33.8 Ph/s"
  const [gamesText, setGamesText] = useState(() => load('rollertoolkit_optimizer_games'))
  useEffect(() => { save('rollertoolkit_optimizer_games', gamesText) }, [gamesText])
  // the extra power card folds away (remembered)
  const [extraOpen, setExtraOpen] = useState(() => load('rollertoolkit_optimizer_extra_open') !== '0')
  useEffect(() => { save('rollertoolkit_optimizer_extra_open', extraOpen ? '1' : '0') }, [extraOpen])
  // freon only counts while the Freon event runs (its dates as saved in admin)
  const [freonEvent, setFreonEvent] = useState<{ start: string | null; end: string | null }[]>([])
  useEffect(() => {
    type Row = { type: string; start_date: string | null; end_date: string | null }
    const keep = (rows: Row[]) => setFreonEvent(rows.filter(r => /freon/i.test(r.type)).map(r => ({ start: r.start_date, end: r.end_date })))
    if (LOCAL_ADMIN) { keep(localRows<Row>('event_data')); return }
    supabase.from('event_data').select('type, start_date, end_date').ilike('type', '%freon%')
      .then(({ data }) => keep((data as Row[] | null) ?? []), () => {})
  }, [])
  const [withSets, setWithSets] = useState(() => load('rollertoolkit_optimizer_sets') !== '0')
  // Miner power goes for raw power only, so sets aren't used there (the choice is kept for the other goals)
  const setsOn = withSets && goal !== 'raw'
  // racks: 'mine' = the racks in the room as they are, empty spots filled from the inventory (then 0% racks);
  // 'plain' = every rack a 0% one (your own 0% racks first, then plain ones), empty spots too
  const [rackMode, setRackMode] = useState<'mine' | 'plain'>(() => {
    const v = load('rollertoolkit_optimizer_racks') ?? load('rollertoolkit_optimizer_room_racks')
    return v === 'plain' ? 'plain' : 'mine'
  })
  useEffect(() => { save('rollertoolkit_optimizer_racks', rackMode) }, [rackMode])
  useEffect(() => { save('rollertoolkit_optimizer_sets', withSets ? '1' : '0') }, [withSets])
  // edit session: the room when editing started, undo / redo stacks, the "save changes?" question,
  // and the point Reset goes back to (the last saved edit)
  const [editStart, setEditStart] = useState<SavedWork | null>(null)
  const [past, setPast] = useState<(SavedWork | null)[]>([])
  const [future, setFuture] = useState<(SavedWork | null)[]>([])
  const [askSave, setAskSave] = useState(false)
  const [resetPoint, setResetPoint] = useState<SavedWork | null>(() => { try { return JSON.parse(load('rollertoolkit_simulator_reset') || 'null') } catch { return null } })
  useEffect(() => { save('rollertoolkit_simulator_reset', resetPoint ? JSON.stringify(resetPoint) : '') }, [resetPoint])
  const [sourcePref, setSource] = useState<'mine' | 'all' | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [bgPref, setBgPref] = useState(() => load(LS_BG))
  // which room's background the pick was made on: a new room (another background) goes back to its own
  const [bgFor, setBgFor] = useState(() => load('rollertoolkit_room_bg_for'))
  useEffect(() => { save(LS_BG, bgPref) }, [bgPref])
  useEffect(() => { save('rollertoolkit_room_bg_for', bgFor) }, [bgFor])
  useEffect(() => { if (bgPref === 'none') setBgPref('') }, [bgPref])
  const appearances = useRoomAppearances()

  useEffect(() => {
    if (!leagues.length) return
    const pendingTitle = pendingProfileLeagueRef.current
    const pendingLeague = pendingTitle ? leagueByName.get(pendingTitle.toUpperCase()) : undefined
    if (pendingLeague) {
      pendingProfileLeagueRef.current = null
      setProfileLeague(pendingLeague.name)
      return
    }
    if (league && league !== 'none' && !leagueByName.has(league.toUpperCase())) setLeague('')
    if (profileLeague && !leagueByName.has(profileLeague.toUpperCase())) setProfileLeague(null)
  }, [league, leagueByName, leagues.length, profileLeague])

  useEffect(() => { save(LS_ROOM, roomText) }, [roomText])
  useEffect(() => { save(LS_INV, invText) }, [invText])
  useEffect(() => { save(LS_INV_RACKS, rackText) }, [rackText])
  useEffect(() => { save(LS_LEAGUE, league) }, [league])
  useEffect(() => { save(LS_ROOMS, activeRoomsPref ? JSON.stringify(activeRoomsPref) : '') }, [activeRoomsPref])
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
    const title = data.profile.leagueTitle?.toUpperCase()
    const matchedLeague = title ? leagueByName.get(title) : undefined
    pendingProfileLeagueRef.current = title && !matchedLeague ? title : null
    setProfileLeague(matchedLeague?.name ?? null)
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
  const sig = useMemo(() => hashOf(`${roomText}\u0000${invText}\u0000${rackText}`), [roomText, invText, rackText])
  const pasted = useMemo(() => {
    const warnings: string[] = []
    let room = { miners: [] as OwnedMiner[], racks: [] as RoomRack[], ownedRooms: undefined as number[] | undefined }
    let inventory: OwnedMiner[] = []
    let invRacks: RoomRack[] = []
    let appearanceId: string | undefined
    let error: string | null = null
    if (roomText.trim()) {
      try {
        const r = parseRoomJson(roomText, dbRacks)
        room = { miners: r.miners, racks: r.racks, ownedRooms: r.ownedRooms }; appearanceId = r.appearanceId; warnings.push(...r.warnings)
      } catch (e: any) { error = `Room data: ${e.message}` }
    }
    if (invText.trim()) {
      const r = parseInventoryText(invText, dbMiners, dbRacks, 'miners')
      // the same miner in the room and the inventory counts as one model (its bonus once), despite rounded power
      inventory = matchToRoom(room.miners, r.miners); invRacks = r.racks; warnings.push(...r.warnings)
      if (r.miners.length === 0) warnings.push('No miners were recognised in the inventory miners text.')
    }
    if (rackText.trim()) {
      const r = parseInventoryText(rackText, dbMiners, dbRacks, 'racks')
      invRacks = [...invRacks, ...r.racks.map(x => ({ ...x, id: `k${x.id}` }))]; warnings.push(...r.warnings)
      if (r.racks.length === 0) warnings.push('No racks were recognised in the inventory racks text.')
    }
    const all = [...room.miners, ...inventory]
    return {
      room, inventory, invRacks, appearanceId, all, warnings, error,
      byUid: new Map(all.map(m => [m.uid, m])),
      original: currentLayout(room.racks, room.miners),
      originalUids: new Set(room.miners.filter(m => m.rackId).map(m => m.uid)),
      dbFilled: inventory.filter(m => m.fromDatabase).length,
    }
  }, [roomText, invText, rackText, dbMiners, dbRacks, setCatalog])

  // Inventory edits: copies you add (or take away) on top of the paste. A new paste clears them
  const invEdits = invEditsRaw && invEditsRaw.sig === sig ? invEditsRaw : null
  useEffect(() => {
    if (invEditsRaw && invEditsRaw.sig !== sig) { setInvEditsRaw(null); try { localStorage.removeItem(LS_INV_EDITS) } catch { /* private mode */ } }
  }, [sig]) // eslint-disable-line react-hooks/exhaustive-deps
  const editInv = (f: (e: InvEdits) => InvEdits) => {
    const next = f(invEdits ?? { sig, miners: [], racks: [], removed: [] })
    const empty = !next.miners.length && !next.racks.length && !next.removed.length
    setInvEditsRaw(empty ? null : next)
    try { if (empty) localStorage.removeItem(LS_INV_EDITS); else localStorage.setItem(LS_INV_EDITS, JSON.stringify(next)) } catch { /* private mode */ }
  }
  const invEditCount = invEdits ? invEdits.miners.length + invEdits.racks.length + invEdits.removed.length : 0
  // what the rest of the simulator uses: the paste with your edits
  const input = useMemo(() => {
    if (!invEdits) return pasted
    const rm = new Set(invEdits.removed)
    const inventory = [...pasted.inventory.filter(m => !rm.has(m.uid)), ...invEdits.miners]
    const invRacks = [...pasted.invRacks.filter(r => !rm.has(r.id)), ...invEdits.racks]
    // a room miner can be removed too, once it's taken off its rack (your real room, Reset to it, still has it)
    const all = [...pasted.room.miners.filter(m => !rm.has(m.uid)), ...inventory]
    return { ...pasted, inventory, invRacks, all, byUid: new Map(all.map(m => [m.uid, m])) }
  }, [pasted, invEdits])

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
  const setWork = (w: Work, opt: string | null = null) => {
    // while editing, every change can be undone
    if (editing) { setPast(p => [...p.slice(-99), saved]); setFuture([]) }
    setSaved({ sig, work: { ...w, extra: w.extra ?? work.extra, spare: w.spare ?? work.spare }, optimizedFor: opt })
  }

  // ── Edit session: undo / redo, then save or discard on Done ──
  const undo = () => {
    if (!past.length) return
    setFuture(f => [saved, ...f]); setSaved(past[past.length - 1]); setPast(p => p.slice(0, -1)); setSelectedUid(null)
  }
  const redo = () => {
    if (!future.length) return
    setPast(p => [...p, saved]); setSaved(future[0]); setFuture(f => f.slice(1)); setSelectedUid(null)
  }
  const startEditing = () => { setEditStart(saved); setPast([]); setFuture([]); setEditing(true); setSelectedUid(null); setNotice(null) }
  const stopEditing = (keep: boolean) => {
    if (keep) setResetPoint(saved)          // the saved room is where Reset goes back to now
    else setSaved(editStart)                // as it was when editing started
    setEditing(false); setAskSave(false); setPast([]); setFuture([]); setSelectedUid(null); setNotice(null)
  }
  const onDone = () => (past.length ? setAskSave(true) : stopEditing(true))
  useEffect(() => {
    if (!editing) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement)?.closest('input, textarea, select')) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo() }
      else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  // miners added from the database live in the simulated room only
  const added = useMemo(() => work.extra ?? [], [work.extra])
  const allMiners = useMemo(() => [...input.all, ...added], [input.all, added])
  // a removed room miner stays known, so "your real room" still shows it on its rack
  const byUid = useMemo(() => new Map([...pasted.room.miners, ...allMiners].map(m => [m.uid, m])), [pasted.room.miners, allMiners])

  // 2. The simulated room
  const layout = useMemo(
    () => layoutFromRows(work.racks, materialize(work, byUid), allMiners),
    [work, byUid, allMiners, setCatalog], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const viewRacks = layout.racks.filter(r => (r.rack.room ?? 1) === viewRoom)
  const positions = rackPositions(viewRoom, work.racks)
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

  // inventory racks not in the room yet, and database matches for "All items"
  const invRackGroups = useMemo(() => {
    const inRoom = new Set(work.racks.map(r => r.id))
    const addedIds = new Set((invEdits?.racks ?? []).map(r => r.id))
    const rm = new Set(invEdits?.removed ?? [])
    type G = { key: string; first: RoomRack; count: number; added: number; was: number; canRemove: boolean; ids: string[]; gone: string[] }
    const map = new Map<string, G>()
    const groupOf = (r: RoomRack) => {
      const k = `${r.name}|${r.rows}|${r.bonus}`
      let g = map.get(k)
      if (!g) { g = { key: k, first: r, count: 0, added: 0, was: 0, canRemove: false, ids: [], gone: [] }; map.set(k, g) }
      return g
    }
    const spare = work.spare ?? []
    for (const r of [...input.invRacks, ...spare]) {
      if (inRoom.has(r.id) || rm.has(r.id)) continue
      const g = groupOf(r); g.count++; g.ids.push(r.id); g.canRemove = true
      if (addedIds.has(r.id)) g.added++
    }
    // racks you removed: still listed (0 left) so one tap brings them back
    const known = [...pasted.invRacks, ...spare, ...input.room.racks]
    for (const id of rm) { const r = known.find(x => x.id === id); if (r) groupOf(r).gone.push(id) }
    for (const g of map.values()) g.was = g.count - g.added + g.gone.length
    return [...map.values()].sort((a, b) => b.first.bonus - a.first.bonus || b.first.rows - a.first.rows)
  }, [input.invRacks, input.room.racks, pasted.invRacks, invEdits, work.racks, work.spare])
  // unplaced miners grouped, in paste order (RollerCoin lists the newest first)
  const myMinerGroups = useMemo(() => {
    const addedIds = new Set((invEdits?.miners ?? []).map(m => m.uid))
    const map = new Map<string, InvGroup>()
    const groupOf = (m: OwnedMiner) => {
      const k = `${m.key}|${m.cells}`
      let g = map.get(k)
      if (!g) { g = { key: k, first: m, count: 0, added: 0, was: 0, canRemove: false, uids: [], gone: [] }; map.set(k, g) }
      return g
    }
    for (const m of layout.unplaced) {
      const g = groupOf(m); g.count++; g.uids!.push(m.uid)
      if (addedIds.has(m.uid)) g.added!++
      g.canRemove = true
    }
    // miners you removed: still listed (0 left) so one tap brings them back
    for (const uid of invEdits?.removed ?? []) { const m = pasted.all.find(x => x.uid === uid); if (m) groupOf(m).gone!.push(uid) }
    for (const g of map.values()) g.was = g.count - g.added! + g.gone!.length
    // paste order (newest first), a removed miner keeping its place; miners only you added count as the newest
    const pos = new Map(pasted.all.map((m, i) => [m.uid, i]))
    const at = (g: InvGroup) => { const i = Math.min(...[...g.uids!, ...g.gone!].map(u => pos.get(u) ?? Infinity)); return Number.isFinite(i) ? i : -1 }
    return [...map.values()].sort((x, y) => at(x) - at(y))
  }, [layout.unplaced, pasted.all, invEdits])

  // ± on an inventory card: one more copy (a removed one comes back first), or one less (your added copies go first)
  const stepMiner = (g: InvGroup, dir: 1 | -1) => editInv(e => {
    if (dir > 0) {
      if (g.gone?.length) return { ...e, removed: e.removed.filter(u => u !== g.gone![0]) }
      const { rackId: _r, slot: _s, ...rest } = g.first
      return { ...e, miners: [...e.miners, { ...rest, uid: newUid('e'), source: 'inventory' }] }
    }
    const mine = g.uids?.find(u => e.miners.some(m => m.uid === u))
    if (mine) return { ...e, miners: e.miners.filter(m => m.uid !== mine) }
    const pastedOne = g.uids?.find(u => pasted.all.some(m => m.uid === u))
    return pastedOne ? { ...e, removed: [...e.removed, pastedOne] } : e
  })
  const stepRack = (g: { first: RoomRack; ids?: string[]; gone?: string[] }, dir: 1 | -1) => editInv(e => {
    if (dir > 0) {
      if (g.gone?.length) return { ...e, removed: e.removed.filter(u => u !== g.gone![0]) }
      return { ...e, racks: [...e.racks, { ...g.first, id: newUid('er'), room: undefined, pos: undefined, assumed: false, inventory: true }] }
    }
    const mine = g.ids?.find(id => e.racks.some(r => r.id === id))
    if (mine) return { ...e, racks: e.racks.filter(r => r.id !== mine) }
    const pastedOne = g.ids?.[0]
    return pastedOne ? { ...e, removed: [...e.removed, pastedOne] } : e
  })
  /** All items, while editing the inventory: one copy into your inventory (not the room) */
  const addDbMinerToInv = (d: Miner, level: number) => {
    const r = d[RARITY_KEYS[level]]
    if (r?.power == null) return
    const norm = d.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    editInv(e => ({ ...e, miners: [...e.miners, {
      uid: newUid('e'), key: `${norm}:${Math.round(r.power!)}`, name: d.name, cells: d.cell === 1 ? 1 : 2,
      power: r.power!, bonus: r.bonus ?? 0, level, source: 'inventory', imageId: d.id,
    }] }))
  }
  const addDbRackToInv = (d: DbRack) => editInv(e => ({ ...e, racks: [...e.racks, {
    id: newUid('er'), name: d.name, rows: Math.max(1, Math.round(d.slots / 2)), bonus: d.bonus, imageId: d.id, fromDatabase: true, inventory: true,
  }] }))

  // League power = room math only; total = RollerCoin's total moved by the changes
  // the player's own freon / hamster % (typed in the power panel), as fractions; empty = RollerCoin's
  const pctOf = (v: string) => (v.trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v) / 100)
  const overrides = { freonPct: pctOf(freonPctText), hamsterPct: pctOf(hamsterPctText), games: gamesText.trim() ? parseHashrate(gamesText) : null }
  const power = powerBreakdown(layout, input.original, extra, 0, overrides)
  const basePower = powerBreakdown(input.original, input.original, extra, 0, overrides)

  // League
  const inferredLeague = input.original.totalPower > 0 ? leagueForPower(input.original.totalPower, leagues)?.name ?? null : null
  const currentLeague = (extra && profileLeague)
    ? profileLeague
    : inferredLeague
  const targetLeague = league === 'none' ? null : (league || currentLeague)
  const capGh = targetLeague ? maxLeaguePowerGh(targetLeague, leagues) : Infinity
  const overCap = Number.isFinite(capGh) && power.league > capGh
  const capPct = Number.isFinite(capGh) ? Math.min(100, (power.league / capGh) * 100) : null
  const gain = layout.rawPower - input.original.rawPower
  const totalGain = power.total - basePower.total

  // Selection + manual moves
  const selected = selectedUid ? byUid.get(selectedUid) ?? null : null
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
  /** take a rack out of the room: it goes back to the inventory (its miners too), unless it was only an empty-spot filler */
  const removeRack = (id: string) => {
    const rack = work.racks.find(r => r.id === id)
    const rows = { ...work.rows }; delete rows[id]
    const filler = !!rack && rack.assumed && /^room\d+_(at|slot)/.test(rack.id)
    const known = !!rack && (input.invRacks.some(r => r.id === id) || (work.spare ?? []).some(r => r.id === id))
    const spare = rack && !filler && !known ? [...(work.spare ?? []), { ...rack, assumed: false, pos: undefined }] : work.spare
    setWork({ racks: work.racks.filter(r => r.id !== id), rows, spare })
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
  // ── Edit mode: add / take off ──
  const flash = (msg: string) => { setNotice(msg); window.setTimeout(() => setNotice(n => (n === msg ? null : n)), 3500) }
  // the miner just put in the room (by a tap or a drop) blinks once, so you can see where it went
  const [placedBlink, setPlacedBlink] = useState<{ uid: string; n: number } | null>(null)
  const blinkPlaced = (uid: string) => setPlacedBlink(b => ({ uid, n: (b?.n ?? 0) + 1 }))
  /** put a miner on the first shelf of the room on screen that has room for it */
  const addMiner = (m: OwnedMiner, isExtra = false) => {
    const order = layout.racks
      .filter(r => (r.rack.room ?? 1) === viewRoom)
      .map(r => ({ r, p: positions.get(r.rack.id) }))
      .sort((a, b) => (a.p?.y ?? 0) - (b.p?.y ?? 0) || (a.p?.x ?? 0) - (b.p?.x ?? 0))
    for (const { r } of order) {
      const i = r.rows.findIndex(row => 2 - cellsOf(row) >= Math.min(2, m.cells))
      if (i < 0) continue
      const rows = (work.rows[r.rack.id] ?? []).map((row, j) => (j === i ? [...row, m.uid] : row))
      while (rows.length < r.rack.rows) rows.push([])
      setWork({ ...work, rows: { ...work.rows, [r.rack.id]: rows }, extra: isExtra ? [...added, m] : added })
      blinkPlaced(m.uid)
      return
    }
    flash(`No free shelf in Room ${viewRoom}${m.cells >= 2 ? ' for a 2-cell miner' : ''}. Take a miner off or add a rack.`)
  }
  /** a miner from the database, at a rarity: new in the simulated room only */
  const addDbMiner = (d: Miner, level: number) => {
    const r = d[RARITY_KEYS[level]]
    if (r?.power == null) return
    const norm = d.name.toLowerCase().replace(/[^a-z0-9]/g, '')
    addMiner({
      uid: `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      key: `${norm}:${Math.round(r.power)}`, name: d.name, cells: d.cell === 1 ? 1 : 2,
      power: r.power, bonus: r.bonus ?? 0, level, source: 'inventory', imageId: d.id,
    }, true)
  }
  /** every miner off the racks, back to the inventory (racks stay; Undo brings them back) */
  const clearMiners = () => {
    const rows = Object.fromEntries(work.racks.map(r => [r.id, Array.from({ length: r.rows }, () => [] as string[])]))
    setWork({ ...work, rows })
    setSelectedUid(null)
  }
  /** click a miner in the room (edit mode): back to the inventory (database miners too, so they can go back in) */
  const takeOff = (m: OwnedMiner) => setWork(withoutMiner(work, m.uid))
  /** put a rack on the first free spot of the room on screen (or the free spot it was dropped on) */
  const placeRack = (rack: RoomRack, at?: { x: number; y: number }) => {
    if (viewRacks.length >= ROOM_RACK_SLOTS[viewRoom]) return flash(`Room ${viewRoom} is full.`)
    const spot = at ?? freeRackSpots(viewRoom, work.racks)[0]
    if (!spot) return flash(`Room ${viewRoom} is full.`)
    const placed: RoomRack = { ...rack, room: viewRoom, pos: spot, assumed: false }
    setWork({ ...work, racks: [...work.racks, placed], rows: { ...work.rows, [placed.id]: Array.from({ length: placed.rows }, () => []) } })
  }
  const dbRackToRoom = (d: DbRack): RoomRack => ({
    id: `dbr_${Date.now().toString(36)}`, name: d.name, rows: Math.max(1, Math.round(d.slots / 2)), bonus: d.bonus, imageId: d.id, fromDatabase: true,
  })
  const addDbRack = (d: DbRack, at?: { x: number; y: number }) => placeRack(dbRackToRoom(d), at)

  // ── Edit mode: dragging (the clicks above still work too) ──
  // what's being dragged; kept in a ref for the drop, and as state for the stage and inventory to show where it can go
  const dragRef = useRef<RoomDrag | null>(null)
  const [dragging, setDragging] = useState<RoomDrag | null>(null)
  // a moment later: changing the page in the same moment a drag starts makes some browsers cancel it
  const startDrag = (d: RoomDrag) => { dragRef.current = d; window.setTimeout(() => setDragging(d), 0) }
  const endDrag = () => { dragRef.current = null; setDragging(null) }
  /** a 1-cell miner takes one side of a shelf, a 2-cell one both: [left, right] (a 2-cell miner's id in both) */
  const sidesOf = (row: string[], cellsOf: (uid: string) => number): (string | null)[] => {
    const s: (string | null)[] = [null, null]
    for (const u of row) {
      if (cellsOf(u) >= 2) { s[0] = u; s[1] = u } else s[s[0] == null ? 0 : 1] = u
    }
    return s
  }
  const rowFrom = (s: (string | null)[]) => [...new Set(s.filter((u): u is string => !!u))]
  /**
   * A miner dropped on a shelf side. What was there goes to where the dragged miner came from (a swap), if it fits;
   * otherwise (or when it came from the inventory) back to the inventory.
   */
  const dropMinerAt = (to: MinerSpot) => {
    const d = dragRef.current
    endDrag()
    if (!d || !dragIsMiner(d)) return
    let m: OwnedMiner | undefined
    let fromDb = false
    if (d.kind === 'miner') m = byUid.get(d.uid)
    else {
      const db = dbMiners.find(x => x.id === d.id)
      const r = db?.[RARITY_KEYS[d.level]]
      if (db && r?.power != null) {
        const norm = db.name.toLowerCase().replace(/[^a-z0-9]/g, '')
        m = { uid: `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, key: `${norm}:${Math.round(r.power)}`, name: db.name,
          cells: db.cell === 1 ? 1 : 2, power: r.power, bonus: r.bonus ?? 0, level: d.level, source: 'inventory', imageId: db.id }
        fromDb = true
      }
    }
    const rack = work.racks.find(r => r.id === to.rackId)
    if (!m || !rack) return
    const moving = m
    const cellsOf = (u: string) => (u === moving.uid ? Math.min(2, moving.cells) : Math.min(2, byUid.get(u)?.cells ?? 1))
    // where it was (in the room), then off its shelf
    let from: { rackId: string; shelf: number } | null = null
    for (const [id, rs] of Object.entries(work.rows)) rs.forEach((r, i) => { if (r.includes(moving.uid)) from = { rackId: id, shelf: i } })
    const rows: Work['rows'] = Object.fromEntries(Object.entries(work.rows).map(([id, rs]) => [id, rs.map(r => r.filter(u => u !== moving.uid))]))
    const target = [...(rows[rack.id] ?? [])]
    while (target.length < rack.rows) target.push([])
    const sides = sidesOf(target[to.shelf] ?? [], cellsOf)
    const cover = cellsOf(moving.uid) >= 2 ? [0, 1] : [to.side]
    const displaced = [...new Set(cover.map(i => sides[i]).filter((u): u is string => !!u))]
    for (const u of displaced) for (let i = 0; i < 2; i++) if (sides[i] === u) sides[i] = null
    for (const i of cover) sides[i] = moving.uid
    target[to.shelf] = rowFrom(sides)
    rows[rack.id] = target
    const src = from as { rackId: string; shelf: number } | null
    if (src && displaced.length && !(src.rackId === rack.id && src.shelf === to.shelf)) {
      const back = sidesOf(rows[src.rackId][src.shelf], cellsOf)
      for (const u of displaced) {
        if (cellsOf(u) >= 2) { if (!back[0] && !back[1]) { back[0] = u; back[1] = u } }
        else { const i = back.findIndex(x => !x); if (i >= 0) back[i] = u }
      }
      rows[src.rackId] = rows[src.rackId].map((r, i) => (i === src.shelf ? rowFrom(back) : r))
    }
    setWork({ ...work, rows, extra: fromDb ? [...added, moving] : added })
    blinkPlaced(moving.uid)
  }
  /** a rack dropped on a spot: an empty one takes it; on another rack, the two swap places */
  const dropRackAt = (at: { col: number; row: number }) => {
    const d = dragRef.current
    endDrag()
    const spot = logicalSpot(viewRoom, at.row, at.col)
    if (!d || !spot) return
    const occupant = viewRacks.find(r => { const p = positions.get(r.rack.id); return p && p.x === spot.x && p.y === spot.y })?.rack
    if (d.kind === 'rack') {
      if (occupant?.id === d.id) return
      const fromPos = positions.get(d.id)
      setWork({ ...work, racks: work.racks.map(r => (r.id === d.id ? { ...r, pos: spot, room: viewRoom } : occupant && r.id === occupant.id ? { ...r, pos: fromPos } : r)) })
    } else if (d.kind === 'invRack' || d.kind === 'dbRack') {
      if (occupant) return flash('That spot has a rack: drop it on an empty spot.')
      if (d.kind === 'invRack') placeRack(d.rack, spot); else addDbRack(d.rack, spot)
    }
  }
  /** a miner or rack dragged out of the room onto the inventory: taken off, like clicking it */
  const dropOnInventory = () => {
    const d = dragRef.current
    endDrag()
    if (d?.kind === 'miner') takeOff(byUid.get(d.uid) ?? ({ uid: d.uid } as OwnedMiner))
    else if (d?.kind === 'rack') removeRack(d.id)
  }
  const placedUids = useMemo(() => new Set(layout.placed.map(m => m.uid)), [layout])
  // on touch screens a long press starts the same drag (touchDrag.ts)
  useTouchDrag(editing)
  const stageDrag: StageDrag = {
    kind: dragging ? (dragIsMiner(dragging) ? 'miner' : 'rack') : null,
    minerCells: dragging?.kind === 'miner' ? byUid.get(dragging.uid)?.cells
      : dragging?.kind === 'dbMiner' ? (dbMiners.find(x => x.id === dragging.id)?.cell === 1 ? 1 : 2) : undefined,
    rackRows: dragging?.kind === 'rack' ? work.racks.find(r => r.id === dragging.id)?.rows
      : dragging?.kind === 'invRack' ? dragging.rack.rows
      : dragging?.kind === 'dbRack' ? Math.max(1, Math.round(dragging.rack.slots / 2)) : undefined,
    minerUid: dragging?.kind === 'miner' ? dragging.uid : undefined,
    blink: placedBlink,
    rackId: dragging?.kind === 'rack' ? dragging.id : undefined,
    startMiner: m => startDrag({ kind: 'miner', uid: m.uid }),
    startRack: id => startDrag({ kind: 'rack', id }),
    end: endDrag,
    dropMiner: dropMinerAt,
    dropRack: dropRackAt,
  }
  // dragged out of the room (a placed miner or a room rack): the inventory takes it back
  const dragFromRoom = !!dragging && ((dragging.kind === 'miner' && placedUids.has(dragging.uid)) || dragging.kind === 'rack')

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
    // a set rack is worth keeping (with sets on) only if you have enough different miners of its set to reach a level
    const setReachable = (r: RoomRack) => {
      const st = rackSetOf(r)
      if (!st) return false
      const have = new Set(allMiners.filter(m => minerSetOf(m, setCatalog)?.id === st.id).map(m => m.name.toLowerCase()))
      const first = Math.min(...st.levels.map(l => l.condition_amount))
      return Number.isFinite(first) && have.size >= first
    }
    const removedIds = new Set(invEdits?.removed ?? [])
    const inventory = [...input.invRacks, ...(work.spare ?? [])].filter(r => !work.racks.some(w => w.id === r.id) && !removedIds.has(r.id))
    const plainRack = (r: RoomRack, k: number): RoomRack =>
      ({ id: `${r.id ?? 'spot'}_plain${k}`, name: '0% Rack 8', rows: 4, bonus: 0, room: r.room, pos: r.pos } as RoomRack)
    let current: RoomRack[]
    let spare: RoomRack[]
    if (rackMode === 'mine') {
      // your racks, in the room and in the inventory, are one pool: the best go into the room, wherever they
      // were (a weaker rack in the room can make way for a better one from the inventory).
      //  - miner power: the biggest racks (more miners), and the LOWEST bonus first: rack % only adds power
      //    that counts toward the league limit, leaving less room for miner power
      //  - bonus / default: set racks first (with sets on), then the HIGHEST bonus, then the biggest
      const better = (a: RoomRack, b: RoomRack) => goal === 'raw'
        ? b.rows - a.rows || a.bonus - b.bonus
        : (setsOn ? (rackSetOf(b) ? 1 : 0) - (rackSetOf(a) ? 1 : 0) : 0) || b.bonus - a.bonus || b.rows - a.rows
      const inRoom = new Set(work.racks.map(r => r.id))
      spare = [...work.racks, ...inventory].sort(better)
      // every spot a rack is in now gets the next best one (its place, its own room); empty spots come after
      current = work.racks.map(r => {
        const pick = spare.shift()!
        return pick.id === r.id ? r : { ...pick, room: r.room, pos: r.pos, ...(inRoom.has(pick.id) ? {} : { assumed: true }) }
      })
    } else {
      // every rack 0%: a rack in the room that already is 0% stays; the others (and empty spots) get your own
      // 0% racks, the biggest first, then plain 0% 8-cell racks. With sets on, a set rack you can level stays.
      spare = inventory.filter(r => r.bonus === 0).sort((a, b) => b.rows - a.rows)
      current = work.racks.map((r, k) => {
        if (r.bonus === 0 || (setsOn && setReachable(r))) return r
        const own = spare.shift()
        return own ? { ...own, room: r.room, pos: r.pos, assumed: true } : plainRack(r, k)
      })
    }
    // a rack the optimizer leaves empty isn't added
    const fillers = rooms.flatMap(n => fillerRacks(n, work.racks)).map(ph => {
      const own = spare.shift()
      return own ? { ...own, room: ph.room, pos: ph.pos, assumed: true } : ph
    })
    const racks = [...current, ...fillers]
    if (racks.length === 0 || allMiners.length === 0) return
    setBusy(true); setSelectedUid(null)
    // the layout on screen (rack by rack, in the same order as the racks sent): the result is never worse than it
    const startRows = racks.map((_, i) => (i < work.racks.length ? work.rows[work.racks[i].id] ?? [] : []))
    const job = { id: Date.now(), racks, miners: allMiners, capGh, goal, sets: setCatalog, withSets: setsOn, startRows }
    const label = `${GOALS.find(g => g.id === goal)?.label.toLowerCase()}${job.withSets ? ' with sets' : ''}${rackMode === 'plain' ? ', 0% racks' : ''} · ${targetLeague ?? 'no limit'}`
    const done = (r: OptimizeResult) => {
      // keep your own racks; new racks only where the optimizer put miners
      const tidy = { ...r, racks: tidyRacks(r.racks, racks) } // reading order: top-left first
      // racks left without miners come down; your own go back to the inventory racks
      const next = workFromLayout(tidy, x => x.rows.some(row => row.length > 0), racks)
      const kept = new Set(next.racks.map(r => r.id))
      const down = racks.filter(r => !kept.has(r.id) && !(r.assumed && /^room\d+_(at|slot)/.test(r.id)))
      const spareIds = new Set([...(work.spare ?? []), ...input.invRacks].map(r => r.id))
      next.spare = [...(work.spare ?? []).filter(r => !kept.has(r.id)), ...down.filter(r => !spareIds.has(r.id)).map(r => ({ ...r, assumed: false, pos: undefined }))]
      // a short note that goes away by itself
      const same = Math.abs(tidy.rawPower - layout.rawPower) < 1 && Math.abs(tidy.totalPower - layout.totalPower) < 1
      flashOpt(same ? 'Already optimized: no changes needed' : `Optimized for ${GOALS.find(g => g.id === goal)?.label.toLowerCase()}`)
      if (!same) setWork(next, label)
      setBusy(false)
    }
    try {
      const worker = new Worker(new URL('./optimizer.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e) => { worker.terminate(); if (e.data.result) done(e.data.result); else setBusy(false) }
      worker.onerror = () => { worker.terminate(); done(optimizeLayout(job.racks, job.miners, job.capGh, job.goal, job.withSets, job.startRows)) }
      worker.postMessage(job)
    } catch {
      setTimeout(() => done(optimizeLayout(job.racks, job.miners, job.capGh, job.goal, job.withSets, job.startRows)), 0)
    }
  }
  // two ways back: the last saved edit, or your real room
  const resetPointNow = resetPoint && resetPoint.sig === sig ? resetPoint : null
  const resetToRoom = () => { setSaved(resetPointNow); setSelectedUid(null) }
  // your real room (the saved layout stays, so you can go back to it)
  const backToRealRoom = () => { setSaved(null); setSelectedUid(null) }
  const atResetPoint = JSON.stringify(saved?.sig === sig ? saved.work : null) === JSON.stringify(resetPointNow?.work ?? null)
  const changed = moves.place.length + moves.remove.length + newRacks.length + removedRacks.length > 0
  const addedCount = moves.place.reduce((n, l) => n + l.count, 0)
  const removedCount = moves.remove.reduce((n, l) => n + l.count, 0)
  // the Changes box: removed first, then added, then racks; only the kinds there are
  const views = ([
    ['removed', removedCount, `${removedCount} removed`],
    ['added', addedCount, `${addedCount} added`],
    ['racks', newRacks.length + removedRacks.length, [newRacks.length && `${newRacks.length} new rack${newRacks.length > 1 ? 's' : ''}`, removedRacks.length && `${removedRacks.length} rack${removedRacks.length > 1 ? 's' : ''} down`].filter(Boolean).join(' · ')],
  ] as const).filter(([, n]) => n > 0).map(([id, , text]) => [id, text] as const)
  const firstView = views[0]?.[0] ?? null
  /** racks grouped by name, size and bonus, highest bonus first */
  const rackGroups = (list: RoomRack[]) => {
    const m = new Map<string, { key: string; name: string; cells: number; bonus: number; count: number }>()
    for (const r of list) {
      const key = `${r.name}|${r.rows}|${r.bonus}`
      const g = m.get(key); if (g) g.count++; else m.set(key, { key, name: r.name, cells: r.rows * 2, bonus: r.bonus, count: 1 })
    }
    return [...m.values()].sort((a, b) => b.bonus - a.bonus || b.count - a.count || a.name.localeCompare(b.name))
  }
  const openView = views.some(([id]) => id === changesView) ? changesView : null
  const setNames = useMemo(() => setCatalog ? Object.values(setCatalog.sets).map(x => x.name).sort((a, b) => a.localeCompare(b)) : [], [setCatalog])
  const hasData = allMiners.length > 0 || work.racks.length > 0
  // nothing of yours loaded: start on the database so a room can be built from scratch
  const source = sourcePref ?? (input.all.length || input.invRacks.length ? 'mine' : 'all')

  const clearAll = () => {
    setRoomText(''); setInvText(''); setRackText(''); setExtra(null); setProfileLeague(null); setSaved(null); setResetPoint(null); setSelectedUid(null); setPasteOpen(true)
  }

  // ── Render ──
  // single-line boxes (paste fills them); same height as the username box
  const pasteCls = 'w-full h-[42px] min-h-[42px] bg-tint-0f0b17 border border-slate-700 rounded-xl text-xs font-mono text-slate-200 px-3 py-[12px] leading-[16px] focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600 placeholder:font-sans'
  const labelCls = 'flex items-center gap-1 text-sm font-semibold text-slate-300 mb-1.5'
  // a box's own clear button, at the end of its label (Clear all, in the card's title, empties every box)
  const clearBox = (has: boolean, clear: () => void, what: string) => has && (
    <button type="button" onClick={clear} title={`Clear the pasted ${what}`} aria-label={`Clear the pasted ${what}`}
      className="ml-auto inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-red-500/10 hover:text-red-300">
      <X className="h-3 w-3" />Clear
    </button>
  )
  const pasteCard = (
    <Card padding="none">
      {/* title + what's loaded; folds into this one line (a click anywhere on it, not only the arrow) */}
      <div onClick={e => { if (!(e.target as Element).closest('button')) setPasteOpen(o => !o) }} className="flex cursor-pointer items-center gap-2 px-3 py-2.5">
        <ClipboardPaste className="h-4 w-4 shrink-0 text-purple-400" />
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-semibold text-white">Your room & inventory</p>
          <p className="truncate text-[11px] text-slate-500">
            {hasData
              ? [input.room.miners.length && `${input.room.miners.length} in room`, input.inventory.length && `${input.inventory.length} miners`, input.invRacks.length && `${input.invRacks.length} racks`].filter(Boolean).join(' · ') || 'Loaded'
              : 'Nothing loaded yet'}
          </p>
        </div>
        {(roomText || invText || rackText) && (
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
      {/* Automatic (username) or Manual (paste) */}
      {pasteOpen && (
        <div role="tablist" aria-label="How to load your room" className="mx-3 mb-1 grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-900/70 p-1">
          {([['auto', 'Username', User], ['manual', 'Paste', ClipboardPaste]] as const).map(([id, label, Icon]) => (
            <button
              key={id} type="button" role="tab" aria-selected={inputMode === id}
              onClick={() => setInputMode(id)}
              className={cn('flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-sm font-medium transition-all',
                inputMode === id ? 'bg-purple-500/20 text-white border-purple-400/50' : 'text-slate-400 hover:text-white border-transparent')}
            >
              <Icon className="h-4 w-4" />{label}
            </button>
          ))}
        </div>
      )}

      {pasteOpen && (
        <div className="grid grid-cols-1 gap-3 px-3 pb-3 pt-1 items-start">
          {inputMode === 'auto' ? (
            <div>
              <p className={labelCls}>Username</p>
              <UsernameFetch
                scope="room"
                onLoaded={d => applyProfile(d)}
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
                {clearBox(!!roomText, () => { setRoomText(''); setExtra(null); setProfileLeague(null) }, 'room')}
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
                <li>Easiest: on rollercoin.com open <b>Inventory → Miners</b>, select all the cards (Ctrl+A) and paste them.</li>
                <li>Exact data: press <b>F12</b> → <b>Network</b> → <b>Fetch/XHR</b>, filter <b>inventory</b>, click <b>Miners</b>, then copy the <b>Response</b> of <b>storage/inventory/miners…</b>.</li>
              </InfoTip>
              {clearBox(!!invText, () => setInvText(''), 'miners')}
            </p>
            <textarea
              value={invText}
              onChange={e => setInvText(e.target.value)}
              placeholder="Paste your inventory miners"
              spellCheck={false} rows={1}
              className={pasteCls}
            />
          </div>
          <div>
            <p className={labelCls}>
              Inventory racks
              <InfoTip title="How to copy your racks">
                <li>On rollercoin.com open <b>Inventory → Racks</b>, select the list (Ctrl+A) and paste it here.</li>
                <li>Bonus and picture come from the rack database by name.</li>
              </InfoTip>
              {clearBox(!!rackText, () => setRackText(''), 'racks')}
            </p>
            <textarea value={rackText} onChange={e => setRackText(e.target.value)} placeholder="Paste your inventory racks" spellCheck={false} rows={1} className={pasteCls} />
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


  const inferredRoomLeague = leagueForPower(power.league, leagues)?.name ?? null
  const roomLeague = changed ? inferredRoomLeague : (currentLeague ?? inferredRoomLeague)
  const leagueImage = leagueImageUrl(roomLeague ? leagueByName.get(roomLeague.toUpperCase())?.id : undefined)
  const cols = roomGridCols(viewRoom)          // logical slots per row (RollerCoin's data)
  const vCols = ROOM_VISUAL_COLS                // as drawn in the game
  const vRows = roomVisualRows(viewRoom)
  const rackAt = new Map(viewRacks.map(r => {
    const p = positions.get(r.rack.id)
    return [p ? `${p.x},${p.y}` : r.rack.id, r] as const
  }))
  const roomPower = (n: number) => layout.racks.filter(r => (r.rack.room ?? 1) === n).reduce((sum, r) => sum + r.rawPower, 0)
  // the room on screen, drawn like the game
  const stageRacks: StageRack[] = viewRacks.flatMap(r => {
    const p = positions.get(r.rack.id); const v = p ? visualSpot(viewRoom, p.x, p.y) : undefined
    return v ? [{ layout: r, col: v.col, row: v.row }] : []
  })
  const stageEmpty = freeRackSpots(viewRoom, work.racks).flatMap(p => { const v = visualSpot(viewRoom, p.x, p.y); return v ? [v] : [] })
  // the player's own room background, unless they picked another one for this same room
  const roomBg = input.appearanceId || DEFAULT_APPEARANCE
  const bgId = bgPref && bgPref !== 'none' && bgFor === roomBg ? bgPref : roomBg
  const bgFolder = bgId ? appearances.find(a => a.id === bgId)?.folder ?? APPEARANCE_FOLDERS[bgId] ?? null : null

  const roomCard = (
    <Card padding="none" className="min-w-0 overflow-hidden">
      {/* Room numbers, the room's racks and power, edit: one row (the background is in the Optimize card) */}
      <div className="flex items-center gap-2 px-3 sm:px-4 py-3 border-b border-slate-700/50 bg-tint-151126">
        {mode !== 'narrow' && <span className="font-display font-semibold text-slate-400 mr-1">Rooms:</span>}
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
                  'h-9 w-10 rounded-lg border-2 font-display font-bold transition-all',
                  active ? 'bg-slate-600/70 border-slate-300/70 text-white shadow-[inset_0_-3px_0_rgba(0,0,0,0.35)]'
                    : on ? 'bg-slate-800/60 border-slate-600 text-slate-300 hover:border-slate-400 hover:text-white'
                      : 'bg-slate-900/40 border-slate-800 text-slate-700 cursor-not-allowed',
                )}
              >{n}</button>
            )
          })}
        </div>
        {rooms.length > 0 && (mode === 'narrow' ? (
          // narrow: the racks over the power
          <span className="min-w-0 text-xs leading-tight text-slate-500">
            <span className="block whitespace-nowrap">{viewRacks.length}/{ROOM_RACK_SLOTS[viewRoom]} racks</span>
            <span className="block whitespace-nowrap font-mono text-purple-300">{formatHashrate(roomPower(viewRoom))}</span>
          </span>
        ) : (
          <span className="min-w-0 truncate text-xs text-slate-500">
            {viewRacks.length}/{ROOM_RACK_SLOTS[viewRoom]} racks · <span className="font-mono text-purple-300">{formatHashrate(roomPower(viewRoom))}</span>
          </span>
        ))}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {/* an icon only (Done keeps its word, so it's clear how to stop) */}
          <Button size="sm" variant={editing ? 'primary' : 'outline'} onClick={() => (editing ? onDone() : startEditing())}
            className={editing ? undefined : 'h-9 w-9 !px-0 justify-center'}
            icon={editing ? <Check className="h-3.5 w-3.5" /> : <Pencil className="h-3.5 w-3.5" />}
            aria-label={editing ? 'Done editing' : 'Edit room'}
            title={editing ? 'Stop editing' : 'Edit the room: add miners and racks, or click a miner to take it off'}>
            {editing ? 'Done' : null}
          </Button>
        </div>
      </div>
      {editing && (
        <div className="flex flex-wrap items-center gap-2 border-b border-purple-500/30 bg-purple-500/10 px-3 sm:px-4 py-2 text-xs text-purple-100">
          <MousePointerClick className="h-4 w-4 shrink-0 text-purple-300" />
          <span title={`Click a miner in the room to take it off; click a miner or rack in the inventory to add it to Room ${viewRoom}`}>Click a miner to remove it · click an item below to add it</span>
          {notice && <span className="font-semibold text-amber-300">{notice}</span>}
          <span className="ml-auto flex items-center gap-1">
            <button type="button" onClick={clearMiners} disabled={!layout.placed.length} title="Take every miner off the racks (they go back to the inventory; Undo brings them back)"
              className="inline-flex items-center gap-1 rounded-md border border-purple-400/40 px-2 py-1 font-semibold text-purple-100 transition enabled:hover:bg-purple-500/25 disabled:opacity-35"><Eraser className="h-3.5 w-3.5" />Clear all</button>
            <button type="button" onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)"
              className="inline-flex items-center gap-1 rounded-md border border-purple-400/40 px-2 py-1 font-semibold text-purple-100 transition enabled:hover:bg-purple-500/25 disabled:opacity-35"><Undo2 className="h-3.5 w-3.5" />Undo</button>
            <button type="button" onClick={redo} disabled={!future.length} title="Redo (Ctrl+Y)"
              className="inline-flex items-center gap-1 rounded-md border border-purple-400/40 px-2 py-1 font-semibold text-purple-100 transition enabled:hover:bg-purple-500/25 disabled:opacity-35"><Redo2 className="h-3.5 w-3.5" />Redo</button>
          </span>
        </div>
      )}
      {/* Done with changes: keep them (the new Reset point) or put the room back as it was */}
      {askSave && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label="Save your changes?">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-tint-1a1528 p-5 shadow-2xl">
            <h3 className="font-display text-lg font-bold text-white">Save your changes?</h3>
            <p className="mt-1 text-sm text-slate-400">Saved changes stay in the room, and Reset will bring you back to this layout. Discarding puts the room back as it was when you started editing.</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setAskSave(false)}>Keep editing</Button>
              <Button variant="outline" size="sm" onClick={() => stopEditing(false)}>Discard</Button>
              <Button size="sm" onClick={() => stopEditing(true)} icon={<Check className="h-3.5 w-3.5" />}>Save</Button>
            </div>
          </div>
        </div>
      )}

      {/* The room */}
      <div>
        {!hasData && !editing && (
          <p className="px-3 py-2 text-center text-sm text-slate-400">Fetch or paste your room, or press <b className="text-slate-200">Edit room</b> to build one from scratch with any rack and miner.</p>
        )}
        {rooms.length === 0 ? (
          <p className="text-sm text-slate-400 py-10 text-center">Turn on at least one room in the panel.</p>
        ) : (
          <div>
            <RoomStage room={viewRoom} racks={stageRacks} empty={stageEmpty} background={bgFolder} appearanceId={bgId} editing={editing}
              minerUrls={imageFor} isNew={isNewMiner} onMinerClick={takeOff} onRemoveRack={removeRack} drag={editing ? stageDrag : undefined} />
          </div>
        )}
      </div>
    </Card>
  )

  // ── Power (only what counts for league placement) ──
  const bonusGh = power.raw * power.bpPercent / 100
  // "All power": the miners' bonus from the room itself; RollerCoin's bonus beyond that is the RLT exchange
  // bonus (worked out, can be typed); freon and hamster as typed or worked out; temporary event boosts left out
  const rcSnap = extra?.rc
  // exchange % = RollerCoin's bonus % (without freon and the hamster) minus your room's bonus %: 514.20% − 511.50% = 2.70%
  const rcBonusPct = rcSnap && rcSnap.miners + rcSnap.games > 0 ? (rcSnap.bonus - rcSnap.freon - (rcSnap.hamster ?? 0)) / (rcSnap.miners + rcSnap.games) * 100 : 0
  // the Freon event is on now (or RollerCoin still counts freon for you)
  const nowMs = Date.now()
  const freonOn = freonEvent.some(e => (!e.start || new Date(e.start).getTime() <= nowMs) && (!e.end || new Date(e.end).getTime() > nowMs)) || (rcSnap?.freon ?? 0) > 0
  const exchangeFromRc = rcSnap ? Math.max(0, Math.round((rcBonusPct - input.original.bpPercent) * 100) / 100) / 100 : 0
  const exchangeTyped = pctOf(exchangePctText)
  const allOf = (p: typeof power, lay: Pick<Layout, 'bpPercent' | 'rackBonusPower' | 'setPower'>) => {
    const exchangePct = exchangeTyped ?? exchangeFromRc
    const bonus = p.miners * lay.bpPercent / 100
    const racks = lay.rackBonusPower + lay.setPower
    const exchange = p.miners * exchangePct
    return {
      miners: p.miners, bonus, bonusPct: lay.bpPercent, racks, games: p.games,
      exchange, exchangePct, exchangeFromRc, freon: freonOn ? p.freon : 0, freonPct: freonOn ? p.freonPct : 0, hamster: p.hamster, hamsterPct: p.hamsterPct,
      total: p.miners + bonus + racks + p.games + exchange + (freonOn ? p.freon : 0) + p.hamster,
    }
  }
  const all = allOf(power, layout), allBase = allOf(basePower, input.original)
  const fmtPct = (x: number) => x.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  // extra power (not for leagues): games + RLT exchange bonus + freon + hamster
  const otherOf = (a: typeof all) => a.games + a.exchange + a.freon + a.hamster
  // with a fetched room from RollerCoin's numbers, else from what's typed
  const otherTotal = otherOf(all), baseOther = otherOf(allBase)
  const topTotal = power.league + otherTotal, baseTop = basePower.league + baseOther
  const rowCls = 'flex items-start justify-between gap-2'
  const valCls = 'text-right font-mono tabular-nums leading-tight'
  /** a line with its % under the name: "Name" / "[%] … power" */
  // a plain function (not a component), so the % boxes keep focus while typing
  const pctLine = ({ label, pct, value, was, cls, hint, edit }: {
    label: string; pct: ReactNode; value: number | null; was: number; cls: string; hint: string; edit?: boolean
  }) => (
    <div title={hint}>
      <dt className="text-slate-400">{label}</dt>
      <div className="mt-0.5 flex items-center justify-between gap-2">
        <span className={cn('flex items-center gap-1 text-xs', !edit && 'font-mono tabular-nums text-fuchsia-300')}>{pct}</span>
        <dd className={cn(valCls, cls)}>{value != null ? formatHashrate(value) : '—'}{value != null && <Delta now={value} was={was} />}</dd>
      </div>
    </div>
  )
  const pctBox = (label: string, text: string, setText: (v: string) => void, fromRc: number) => (
    <>
      <input value={text} onChange={e => setText(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal"
        placeholder={(fromRc * 100).toLocaleString(undefined, { maximumFractionDigits: 2, useGrouping: false })} aria-label={`${label} %`}
        className={cn('h-6 w-20 rounded border bg-tint-0f0b17 px-1.5 text-right text-xs tabular-nums focus:border-purple-500 focus:outline-none', text ? 'border-purple-500/70 text-white' : 'border-slate-700 text-slate-300')} />
      <span className="text-slate-400">%</span>
      {text && <button type="button" onClick={() => setText('')} title="Use RollerCoin’s value" className="text-slate-500 hover:text-white"><RotateCcw className="h-3 w-3" /></button>}
    </>
  )
  const totalRow = (label: string, value: number, was: number) => (
    <div className={cn(rowCls, 'border-t border-slate-700/40 pt-1.5')}>
      <dt className="font-semibold text-white">{label}</dt>
      <dd className={cn(valCls, 'font-bold text-white')}>{formatHashrate(value)}<Delta now={value} was={was} /></dd>
    </div>
  )
  // the Total power card's contents; narrow, the top bar turns into this card when opened (with its chevron in the corner)
  const totalBody = (corner?: ReactNode) => (
    <>
      <div className="flex items-center gap-3">
        <div className="h-12 w-12 shrink-0 flex items-center justify-center">
          {leagueImage ? <img src={leagueImage} alt={roomLeague ?? ''} title={roomLeague ?? ''} className="max-h-full max-w-full [image-rendering:pixelated]" /> : <Zap className="h-6 w-6 text-purple-300" />}
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Total power <span className="normal-case font-normal text-slate-500">· {roomLeague ?? 'League unavailable'}</span></p>
          <p className="font-display text-2xl font-bold text-white tabular-nums">{formatHashrate(topTotal)}</p>
          {changed && Math.abs(topTotal - baseTop) >= 1 && (
            <p className={cn('text-xs tabular-nums', topTotal > baseTop ? 'text-emerald-400' : 'text-red-400')}>
              {topTotal > baseTop ? '+' : '−'}{formatHashrate(Math.abs(topTotal - baseTop))} vs your room
            </p>
          )}
        </div>
        {corner}
      </div>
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
    </>
  )
  const powerCard = (
    <>
    {/* everything together; the bar is league power against the league's limit. Narrow: the opened top bar is this card */}
    {mode !== 'narrow' && <Card padding="sm" className="space-y-3">
      {totalBody()}
    </Card>}

    {/* what counts for leagues: the room's own power */}
    <Card padding="sm" className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">League power</p>
      <dl className="space-y-1.5 text-sm">
        <div className={rowCls}><dt className="text-slate-400">Miner power</dt><dd className={cn(valCls, 'text-white')}>{formatHashrate(power.raw)}<Delta now={power.raw} was={basePower.raw} /></dd></div>
        {pctLine({label: "Bonus power", pct: <span className="leading-tight">+{fmtPct(power.bpPercent)}%<PctDelta now={power.bpPercent} was={input.original.bpPercent} /></span>, value: bonusGh, was: input.original.rawPower * input.original.bpPercent / 100, cls: "text-white",
          hint: "Bonus from the miners in your room (their bonus % and sets)"})}
        {power.rackBonus >= 1 && <div className={rowCls}><dt className="text-slate-400">Rack bonus</dt><dd className={cn(valCls, 'text-white')}>{formatHashrate(power.rackBonus)}<Delta now={power.rackBonus} was={basePower.rackBonus} /></dd></div>}
        {layout.setPower >= 1 && <div className={rowCls}><dt className="text-slate-400">Set power</dt><dd className={cn(valCls, 'text-white')}>{formatHashrate(layout.setPower)}<Delta now={layout.setPower} was={input.original.setPower} /></dd></div>}
        {totalRow('League total', power.league, basePower.league)}
      </dl>
      {/* sets with miners in the room: every level reached adds its reward (its % is in the bonus above) */}
      {layout.sets.length > 0 && (
        <div className="border-t border-slate-700/50 pt-2">
          <p className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            Sets <span className="font-mono normal-case text-fuchsia-300">+{layout.setPercent.toLocaleString(undefined, { maximumFractionDigits: 2 })}%</span>
          </p>
          <ul className="space-y-1 text-xs">
            {layout.sets.map(st => (
              <li key={st.id} className="flex items-center justify-between gap-2" title={st.next ? `Next level at ${st.next.need} different miners: ${[st.next.percent && `+${st.next.percent}%`, st.next.power && `+${formatHashrate(st.next.power)}`].filter(Boolean).join(' · ')}` : 'Every level reached'}>
                <span className="min-w-0 truncate text-slate-300">{st.name} <span className="text-slate-500">· {st.unique}{st.next ? `/${st.next.need}` : ''} miners · lvl {st.reached}/{st.levels}</span></span>
                <span className={cn('shrink-0 font-mono tabular-nums', st.reached ? 'text-fuchsia-300' : 'text-slate-600')}>
                  {st.reached ? [st.percent && `+${st.percent.toLocaleString(undefined, { maximumFractionDigits: 2 })}%`, st.power && `+${formatHashrate(st.power)}`].filter(Boolean).join(' · ') : '—'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>

    {/* extra power: not for leagues */}

      {/* always there; folds away. Before a fetch it says how to fill it in */}
      <Card padding="sm" className="space-y-2">
        <button type="button" onClick={() => setExtraOpen(o => !o)} aria-expanded={extraOpen}
          className="flex w-full items-center justify-between gap-2 text-left">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Extra power</span>
          <span className="flex items-center gap-2">
            {!extraOpen && otherTotal > 0 && <span className={cn(valCls, 'text-xs text-white')}>{formatHashrate(otherTotal)}</span>}
            <ChevronDown className={cn('h-4 w-4 text-slate-400 transition', extraOpen && 'rotate-180')} />
          </span>
        </button>
        {extraOpen && (
          <dl className="space-y-1.5 text-sm">
            {power.rc ? (
              <div className={rowCls} title="Power from games"><dt className="text-slate-400">Games</dt><dd className={cn(valCls, 'text-white')}>{formatHashrate(all.games)}</dd></div>
            ) : (
              <div title="Power from games: type it with its unit (e.g. 33.8 Ph/s)">
                <dt className="text-slate-400">Games</dt>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <input value={gamesText} onChange={e => setGamesText(e.target.value)} placeholder="e.g. 33.8 Ph/s" aria-label="Games power"
                    className={cn('h-6 w-28 rounded border bg-tint-0f0b17 px-1.5 text-right text-xs tabular-nums focus:border-purple-500 focus:outline-none',
                      gamesText && overrides.games == null ? 'border-red-500/70 text-red-200' : gamesText ? 'border-purple-500/70 text-white' : 'border-slate-700 text-slate-300')} />
                  <dd className={cn(valCls, 'text-white')}>{all.games ? formatHashrate(all.games) : '—'}</dd>
                </div>
              </div>
            )}
            {pctLine({label: "Exchange bonus", edit: true, pct: pctBox('Exchange bonus', exchangePctText, setExchangePctText, all.exchangeFromRc), value: all.exchangePct ? all.exchange : null, was: allBase.exchange, cls: "text-white",
              hint: "Bonus from exchanging RLT = miner power × its %. With a fetched room it starts at RollerCoin’s bonus % (without freon and the hamster) minus your room’s bonus %; type your own to change it."})}
            {freonOn && pctLine({label: "Freon", edit: true, pct: pctBox('Freon', freonPctText, setFreonPctText, extra?.rc?.freonPct ?? 0), value: all.freonPct ? all.freon : null, was: allBase.freon, cls: "text-white",
              hint: "Freon = (miners + games) × freon %. From your fetched room, or type your own. Only while the Freon event runs."})}
            {pctLine({label: "Hamster", edit: true, pct: pctBox('Hamster', hamsterPctText, setHamsterPctText, extra?.rc?.hamsterPct ?? 0), value: all.hamsterPct ? all.hamster : null, was: allBase.hamster, cls: "text-white",
              hint: "Hamster boost = (miners + games) × hamster %. From your fetched room (a hamster on Remote Bonus), or type your own."})}
            {totalRow('Extra total', otherTotal, baseOther)}
          </dl>
        )}
      </Card>
    </>
  )

  const powerSide = (
    <>
        {leaguesLoading && <p className="text-xs text-slate-400">Loading league catalog...</p>}
        {leaguesError && (
          <ErrorState
            title="Could not load leagues"
            message={leaguesError}
            onRetry={() => { refetchLeagues() }}
            className="py-6"
          />
        )}
        {powerCard}
    </>
  )
  const inventoryEl = (
        <RoomInventory editing={editing} source={source} setSource={setSource} setNames={setNames} minerSet={m => minerSetOf(m, setCatalog)?.name ?? null}
          rackSet={r => findDbRack(r.name, null, dbRacks)?.set ?? null} dbMinerSet={d => (d.set_id && setCatalog?.sets[d.set_id]?.name) || null} myMiners={myMinerGroups} myRacks={invRackGroups}
          dbMiners={dbMiners} dbRacks={dbRacks} imageFor={imageFor} onAddMiner={m => addMiner(m)} onAddDbMiner={addDbMiner} onAddRack={r => placeRack(r)} onAddDbRack={d => addDbRack(d)}
          editCount={invEditCount} onResetEdits={() => editInv(e => ({ ...e, miners: [], racks: [], removed: [] }))}
          onStepMiner={stepMiner} onStepRack={stepRack} onAddDbMinerToInv={addDbMinerToInv} onAddDbRackToInv={addDbRackToInv}
          drag={{ start: startDrag, end: endDrag, fromRoom: editing && dragFromRoom, dropHere: dropOnInventory, current: dragging }}
          emptyHint={{ miners: allMiners.length ? 'Every miner is on a rack.' : 'Paste your inventory miners in the panel to see them here.', racks: input.invRacks.length ? 'Every inventory rack is in the room.' : 'Paste your inventory racks in the panel to see them here.' }} />
  )
  const controls = (
    <>
        {pasteCard}
      <Card padding="sm" className="space-y-2.5">
        {/* the whole card folds away to its header (remembered), Optimize and the two ways back too */}
        <button type="button" onClick={() => setSettingsOpen(o => !o)} aria-expanded={settingsOpen} className="flex w-full items-baseline gap-2 text-left">
          <h3 className="font-display text-sm font-semibold text-white">Optimize</h3>
          {!settingsOpen && <span className="min-w-0 truncate text-xs text-slate-400">{targetLeague ? `Stay in ${targetLeague}` : 'No limit'} · {GOALS.find(g => g.id === goal)?.label} · Rooms {rooms.join(', ')}</span>}
          <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 self-center text-slate-400 transition-transform', settingsOpen && 'rotate-180')} />
        </button>
        {settingsOpen && <>
        <div className="block">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1"><Target className="h-3.5 w-3.5" /> Target league</span>
          <LeaguePicker value={league} onChange={setLeague} disabled={leaguesLoading || !!leaguesError || leagues.length === 0}
            currentLeague={currentLeague}
            noLimitHint={goal === 'raw' ? 'most miner power' : goal === 'bonus' ? 'most bonus' : 'most total power'}
            options={leagues.map(item => ({ name: item.name, icon: leagueImageUrl(item.id), maxGh: maxLeaguePowerGh(item.name, leagues) }))} />
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1" title="Click a room to turn it on or off">Rooms you have</p>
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
                    on ? 'bg-purple-500/25 border-purple-400/70 text-white shadow-[0_0_10px_rgb(var(--c-purple-500)/0.3)]'
                       : 'bg-slate-900/50 border-slate-700 text-slate-500 hover:text-slate-300 hover:border-slate-500',
                  )}
                >{n}</button>
              )
            })}
          </div>
        </div>
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 mb-1">Optimize for</p>
          {/* the same joined buttons as "My items / All items": each as wide as its label needs */}
          <div role="radiogroup" aria-label="Optimize for" className="flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
            {GOALS.map(g => (
              <button
                key={g.id} type="button" role="radio" aria-checked={goal === g.id}
                onClick={() => setGoal(g.id)} title={g.hint}
                className={cn('flex-auto whitespace-nowrap px-2.5 py-2.5 transition', goal === g.id ? 'choice-on' : 'text-slate-400 hover:text-white')}
              >{g.label}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Racks</p>
          <div role="radiogroup" aria-label="Racks" className="flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
            {([
              ['mine', 'My racks', 'The racks in your room as they are; empty spots get your inventory racks, then 0% racks'],
              ['plain', '0% racks', 'Every rack a 0% one: your own 0% racks first, then plain 0% racks (with sets on, set racks you can level stay)'],
            ] as const).map(([id, l, hint]) => (
              <button key={id} type="button" role="radio" aria-checked={rackMode === id} title={hint} onClick={() => setRackMode(id)}
                className={cn('flex-1 whitespace-nowrap px-2.5 py-2.5 transition', rackMode === id ? 'choice-on' : 'text-slate-400 hover:text-white')}>{l}</button>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400"><ImageIcon className="h-3.5 w-3.5" /> Room background</p>
          <select value={bgId} onChange={e => { setBgPref(e.target.value === roomBg ? '' : e.target.value); setBgFor(roomBg) }} title="Room background"
            className="h-9 w-full rounded-xl border border-slate-700 bg-tint-0f0b17 px-2.5 text-sm text-white focus:border-purple-500 focus:outline-none">
            {appearances.filter(a => a.folder).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
        {goal !== 'raw' && (
          <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-300" title="Put set miners on their own set’s racks, for the set bonus">
            <input type="checkbox" checked={withSets} onChange={e => setWithSets(e.target.checked)} className="mt-0.5 h-3.5 w-3.5 accent-purple-500" />
            <span>Use sets</span>
          </label>
        )}
        <div className="space-y-2">
          <Button className="w-full" onClick={optimize} loading={busy} icon={<Sparkles className="h-4 w-4" />} disabled={!hasData || allMiners.length === 0 || leaguesLoading || !!leaguesError || leagues.length === 0}>
            {busy ? 'Optimizing…' : 'Optimize'}
          </Button>
          {/* two ways back: the layout you last saved after editing, or your real room */}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" size="sm" onClick={resetToRoom} disabled={!resetPointNow || atResetPoint} icon={<RotateCcw className="h-3.5 w-3.5" />}
              title="Back to the layout you last saved after editing">
              Saved layout
            </Button>
            <Button variant="outline" size="sm" onClick={backToRealRoom} disabled={!saved || saved.sig !== sig} icon={<RotateCcw className="h-3.5 w-3.5" />}
              title="Back to your room as RollerCoin has it">
              My room
            </Button>
          </div>
        </div>
        </>}
        {optNote && <p className="text-[11px] text-emerald-400/90" role="status">{optNote}</p>}
      </Card>

      {changed && (
        <Card padding="sm" className="space-y-2.5">
          {/* header + arrow: opens straight to the removed miners (or the first kind of change there is) */}
          <button type="button" aria-expanded={!!openView} onClick={() => setChangesView(openView ? null : firstView)} className="flex w-full items-center gap-2 text-left">
            <h3 className="font-display text-sm font-semibold text-white">Changes</h3>
            <ChevronDown className={cn('ml-auto h-4 w-4 shrink-0 text-slate-400 transition-transform', openView && 'rotate-180')} />
          </button>
          {/* the kinds of change as plain words; the one shown is underlined */}
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {views.map(([id, text]) => (
              <button key={id} type="button" onClick={() => setChangesView(v => (v === id ? null : id))} aria-pressed={openView === id}
                className={cn('transition', openView === id ? 'text-white underline decoration-purple-400 underline-offset-4' : 'text-slate-400 hover:text-white')}>
                {text}
              </button>
            ))}
          </div>
          {openView === 'removed' && <MoveList title="Take off (to inventory)" tone="out" icon={<ArrowUpFromLine className="h-3.5 w-3.5 text-slate-400" />} lines={moves.remove} />}
          {openView === 'added' && <MoveList title="Put on racks" tone="in" icon={<ArrowDownToLine className="h-3.5 w-3.5 text-purple-400" />} lines={moves.place} />}
          {openView === 'racks' && (
            <div className="space-y-2">
              {/* the racks themselves, grouped: take down first, then place */}
              {([
                ['Take down (to inventory)', removedRacks, <ArrowUpFromLine key="o" className="h-3.5 w-3.5 text-slate-400" />, 'text-slate-300'],
                ['Place', newRacks, <ArrowDownToLine key="i" className="h-3.5 w-3.5 text-purple-400" />, 'text-fuchsia-200'],
              ] as const).filter(([, list]) => list.length > 0).map(([title, list, icon, cls]) => (
                <div key={title}>
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-slate-300">{icon}{title}</p>
                  <ul className="space-y-1">
                    {rackGroups(list).map(g => (
                      <li key={g.key} className="flex items-center justify-between gap-2 rounded-md bg-black/20 px-2 py-1 text-xs">
                        <span className={cn('min-w-0 truncate', cls)}><b className="text-white">{g.count}×</b> {g.name}</span>
                        <span className="shrink-0 font-mono tabular-nums text-cyan-300">{g.bonus}%</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

    </>
  )
  // narrow: one line with the result, always in view; tap it for the power details. At the top of the page they
  // open in line (pushing the room down); scrolled down, they open over the page under the bar
  const summaryBar = (
    <div className="sticky top-0 z-20">
      <button type="button" onClick={() => setPowerOpen(o => !o)} aria-expanded={powerOpen} title={powerOpen ? 'Hide the power details' : 'Show the power details'}
        className={cn('w-full border border-slate-700 text-left', powerOpen ? 'block space-y-3 rounded-t-xl border-b-0 bg-tint-1b1830 p-3' : 'flex items-center gap-3 rounded-xl bg-tint-1b1830/95 px-3 py-2 backdrop-blur')}>
        {powerOpen ? totalBody(<ChevronUp className="ml-auto h-4 w-4 shrink-0 self-start text-slate-400" />) : (<>
        {leagueImage ? <img src={leagueImage} alt="" className="h-7 w-7 shrink-0 object-contain [image-rendering:pixelated]" /> : <Zap className="h-5 w-5 shrink-0 text-purple-300" />}
        <span className="font-display text-lg font-bold tabular-nums text-white">{formatHashrate(topTotal)}</span>
        {targetLeague && capPct != null && (
          <span className={cn('ml-auto text-right text-[11px] leading-tight', overCap ? 'text-red-300' : 'text-slate-400')}>
            {overCap ? `${formatHashrate(power.league - capGh)} over` : `${formatHashrate(capGh - power.league)} left`}<br />in {targetLeague}
          </span>
        )}
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400', !(targetLeague && capPct != null) && 'ml-auto')} />
        </>)}
      </button>
      {powerOpen && (
        <div className={cn('space-y-2.5 rounded-b-xl border border-t-0 border-slate-700 bg-tint-1b1830 p-2.5 pt-0 [&>*]:shadow-none',
          stuck && 'absolute inset-x-0 top-full max-h-[50vh] overflow-y-auto shadow-2xl shadow-black/60 [scrollbar-width:thin]')}>
          {powerSide}
        </div>
      )}
    </div>
  )

  if (mode === 'medium') {
    // two columns: the room (and the inventory under it); the controls with the power under them on the right
    return (
      <div ref={layoutRef} className="grid grid-cols-[minmax(0,1fr)_290px] items-start gap-2.5">
        <div className="min-w-0 space-y-2.5">{roomCard}{inventoryEl}</div>
        <aside className="space-y-2.5">{controls}<div className="space-y-2.5">{powerSide}</div></aside>
      </div>
    )
  }
  if (mode === 'narrow') {
    // one column: the result in one line (tap it for the power details), the room with the inventory under it, the controls
    return (
      <div ref={layoutRef} className="space-y-2.5">
        <div ref={stickMarker} aria-hidden className="h-px -mb-[11px]" />
        {summaryBar}
        {roomCard}
        {inventoryEl}
        {controls}
      </div>
    )
  }
  return (
    // wide window: power on the left, the room in the middle, what you can change on the right
    <div ref={layoutRef} className="grid grid-cols-[290px_minmax(0,1fr)_290px] items-start gap-2.5" style={fill ? { height: fill } : undefined}>
      <aside className="space-y-2.5 pr-1 [scrollbar-width:thin]" style={sideStyle}>
        {powerSide}
      </aside>
      <div className="min-w-0 space-y-2.5 pr-1 [scrollbar-width:thin]" style={colStyle}>
        {roomCard}
        {inventoryEl}
      </div>
      <aside className="space-y-2.5 pr-1 [scrollbar-width:thin]" style={sideStyle}>
        {controls}
      </aside>
    </div>
  )
}
