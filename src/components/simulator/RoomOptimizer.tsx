import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ClipboardPaste, Sparkles, ArrowDownToLine, ArrowUpFromLine,
  AlertTriangle, Info, Plus, Trash2, Zap, Trophy, Target,
} from 'lucide-react'
import { Card }   from '../ui/Card'
import { Button } from '../ui/Button'
import { cn, RC } from '../../lib/utils'
import {
  parseRoomJson, parseInventoryText, currentLayout, optimizeLayout,
  diffLayouts, formatHashrate, LEVEL_NAMES, ROOM_RACK_SLOTS, ROOM_NUMBERS, placeholderRack,
  type OwnedMiner, type RoomRack, type RackLayout, type MoveLine, type OptimizeResult, type ExtraPower,
} from '../../lib/roomOptimizer'
import { UsernameFetch } from '../UsernameFetch'
import type { RcUserLookup } from '../../lib/rcProfile'
import { LEAGUE_RANGES, leagueMaxGh, leagueForPower } from '../../constants'
import { Spinner } from '../ui/Spinner'
import type { Miner, Rack } from '../../types'

const LS_ROOM = 'roller_toolkit_optimizer_room'
const LS_INV  = 'roller_toolkit_optimizer_inventory'
const LS_RACKS = 'roller_toolkit_optimizer_manual_racks'
const LS_LEAGUE = 'roller_toolkit_optimizer_league'
const LS_VIEW = 'roller_toolkit_optimizer_view'
const LS_ROOMS = 'roller_toolkit_optimizer_rooms'
const LS_FILL = 'roller_toolkit_optimizer_fill_racks'
const LS_EXTRA = 'roller_toolkit_optimizer_extra_power'
const LS_PROFILE_LEAGUE = 'roller_toolkit_optimizer_profile_league'

/** '' = stay in the current league, 'none' = no limit, otherwise a league name */
type LeagueChoice = string

const load = (k: string) => { try { return localStorage.getItem(k) ?? '' } catch { return '' } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* storage unavailable */ } }

// ── Small pieces ──────────────────────────────

/** Collapsible "how to copy this manually" steps under a paste box. */
function HowTo({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="mt-1.5 group">
      <summary className="cursor-pointer select-none text-xs text-purple-300 hover:text-purple-200 list-none flex items-center gap-1">
        <Info className="h-3.5 w-3.5" />{title}
      </summary>
      <ol className="mt-1.5 ml-5 list-decimal space-y-1 text-xs text-slate-400">{children}</ol>
    </details>
  )
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub?: string; accent?: boolean }) {
  return (
    <div className={cn('rounded-xl p-3 border', accent ? 'bg-purple-500/10 border-purple-500/30' : 'bg-slate-800/40 border-slate-700/50')}>
      <p className="text-[11px] uppercase tracking-wide text-slate-400">{label}</p>
      <p className={cn('font-display font-bold text-xl mt-0.5', accent ? 'text-purple-300' : 'text-white')}>{value}</p>
      {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
    </div>
  )
}

function MinerChip({ m, isNew, bpCounted }: { m: OwnedMiner; isNew: boolean; bpCounted: boolean }) {
  const [imgOk, setImgOk] = useState(!!m.imageId)
  return (
    <div
      className={cn(
        'flex items-center gap-2 rounded-lg px-2 py-1.5 border min-w-0',
        m.cells >= 2 ? 'col-span-2' : 'col-span-1',
        isNew ? 'bg-purple-500/10 border-purple-500/40' : 'bg-slate-800/60 border-slate-700/60',
      )}
      title={`${m.name} · ${formatHashrate(m.power)} · ${m.bonus}% BP${m.bonus > 0 && !bpCounted ? ' (duplicate: BP already counted)' : ''} · ${m.cells} cell${m.cells > 1 ? 's' : ''}`}
    >
      {imgOk && m.imageId && (
        <img src={RC.minerImage(m.imageId)} alt="" className="h-6 w-10 object-contain shrink-0" onError={() => setImgOk(false)} />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-white truncate">
          {m.name}
          {m.level != null && m.level > 0 && <span className="text-slate-400 font-normal"> · {LEVEL_NAMES[m.level] ?? `Lv.${m.level + 1}`}</span>}
        </p>
        <p className="text-[10px] text-slate-400 font-mono truncate">
          {formatHashrate(m.power)}
          <span className="text-slate-600"> · </span>
          {m.bonus > 0 && !bpCounted
            ? <span className="text-slate-500" >{m.bonus}% BP <span className="font-sans">(dup)</span></span>
            : <span className={m.bonus > 0 ? 'text-fuchsia-300' : 'text-slate-500'}>{m.bonus}% BP</span>}
        </p>
      </div>
      {isNew && <span className="text-[9px] font-bold uppercase text-purple-300 shrink-0">new</span>}
    </div>
  )
}

function RackView({ layout, currentIds, bpCountedIds }: { layout: RackLayout; currentIds: Set<string>; bpCountedIds: Set<string> }) {
  const { rack, rows } = layout
  return (
    <Card padding="sm">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{rack.name}{rack.room ? <span className="font-normal text-slate-500"> · Room {rack.room}</span> : null}{rack.assumed && <span className="font-normal italic text-slate-500"> · assumed</span>}</p>
          <p className="text-xs text-slate-400">
            {rack.rows * 2} cells{rack.bonus > 0 && <span className="text-purple-400"> · +{rack.bonus}% rack bonus</span>}
          </p>
        </div>
        <p className="text-sm font-mono text-purple-300 shrink-0">{formatHashrate(layout.rawPower)}</p>
      </div>
      <div className="space-y-1.5">
        {rows.map((row, i) => (
          <div key={i} className="grid grid-cols-2 gap-1.5">
            {row.length === 0 && <div className="col-span-2 h-[42px] rounded-lg border border-dashed border-slate-700/70" />}
            {row.map(m => <MinerChip key={m.uid} m={m} isNew={!currentIds.has(m.uid)} bpCounted={bpCountedIds.has(m.uid)} />)}
            {row.length === 1 && row[0].cells < 2 && <div className="h-[42px] rounded-lg border border-dashed border-slate-700/70" />}
          </div>
        ))}
      </div>
    </Card>
  )
}

// ── Room-style rack view (like the in-game room) ──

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
      src={urls[i]}
      alt={name}
      loading="lazy"
      draggable={false}
      onError={() => setI(n => n + 1)}
      className="max-w-full max-h-full object-contain [image-rendering:pixelated] drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]"
    />
  )
}

function RoomMiner({ m, isNew, bpCounted, imageUrls }: { m: OwnedMiner; isNew: boolean; bpCounted: boolean; imageUrls: string[] }) {
  const badge = m.level != null ? LEVEL_BADGE[m.level] : null
  return (
    <div
      className={cn(
        'group relative h-full flex items-end justify-center',
        m.cells >= 2 ? 'col-span-2' : 'col-span-1',
      )}
      tabIndex={0}
    >
      <div className={cn('relative w-full h-full flex items-end justify-center px-0.5 pb-[3px]', isNew && 'rounded-md bg-purple-500/15 ring-1 ring-purple-400/60')}>
        <MinerPicture urls={imageUrls} name={m.name} />
        {badge && (
          <span className={cn('absolute top-0 left-0 px-1 rounded-[3px] text-[8px] font-bold leading-[12px] shadow', badge.cls)}>{badge.label}</span>
        )}
      </div>
      {/* Hover / focus details */}
      <div className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 z-30 hidden group-hover:block group-focus:block w-max max-w-[220px] rounded-lg border border-slate-600 bg-[#120c1d] px-2.5 py-1.5 shadow-xl">
        <p className="text-xs font-semibold text-white">
          {m.name}{m.level != null && m.level > 0 && <span className="font-normal text-slate-400"> · {LEVEL_NAMES[m.level]}</span>}
        </p>
        <p className="text-[11px] font-mono text-slate-300">{formatHashrate(m.power)}</p>
        <p className="text-[11px] text-slate-400">
          {m.bonus > 0 ? (bpCounted ? <span className="text-fuchsia-300">{m.bonus}% BP</span> : <>{m.bonus}% BP · duplicate, not counted again</>) : '0% BP'}
          {' · '}{m.cells} cell{m.cells > 1 ? 's' : ''}
        </p>
        {isNew && <p className="text-[11px] text-purple-300 font-medium">Moved in from inventory</p>}
      </div>
    </div>
  )
}

function RoomRackView({ layout, currentIds, bpCountedIds, imageFor }: {
  layout: RackLayout
  currentIds: Set<string>
  bpCountedIds: Set<string>
  imageFor: (m: OwnedMiner) => string[]
}) {
  const { rack, rows } = layout
  return (
    <div
      className={cn('w-[150px] shrink-0', rack.assumed && 'opacity-80')}
      title={`${rack.name}${rack.bonus > 0 ? ` · +${rack.bonus}% rack bonus` : ''}${rack.assumed ? ' · assumed: fills an empty rack slot' : ''}`}
    >
      {/* the rack: two metal posts with a shelf under every row */}
      <div className="relative px-[7px] pt-1 pb-[6px]">
        <div className="absolute left-0 top-0 bottom-0 w-[5px] rounded-sm bg-gradient-to-r from-slate-300 via-slate-400 to-slate-600 shadow-[1px_0_2px_rgba(0,0,0,0.5)]" />
        <div className="absolute right-0 top-0 bottom-0 w-[5px] rounded-sm bg-gradient-to-r from-slate-500 via-slate-400 to-slate-300 shadow-[-1px_0_2px_rgba(0,0,0,0.5)]" />
        {rack.bonus > 0 && (
          <span className="absolute -top-2 right-1 z-10 px-1 rounded bg-purple-500 text-[8px] font-bold text-white leading-[12px]">+{rack.bonus}%</span>
        )}
        {rows.map((row, i) => (
          <div key={i} className="relative">
            <div className="grid grid-cols-2 gap-[3px] h-[50px]">
              {row.map(m => (
                <RoomMiner key={m.uid} m={m} isNew={!currentIds.has(m.uid)} bpCounted={bpCountedIds.has(m.uid)} imageUrls={imageFor(m)} />
              ))}
              {row.length === 0 && <div className="col-span-2" />}
            </div>
            {/* shelf */}
            <div className="h-[5px] -mx-[7px] rounded-[1px] bg-gradient-to-b from-slate-400 to-slate-600 shadow-[0_2px_3px_rgba(0,0,0,0.55)]" />
          </div>
        ))}
      </div>
      <div className="mt-1.5 text-center">
        <p className="text-[11px] font-mono text-purple-300 leading-tight">{formatHashrate(layout.rawPower)}</p>
        <p className="text-[10px] text-slate-500 leading-tight truncate">{rack.name}{rack.assumed && <span className="italic"> · assumed</span>}</p>
      </div>
    </div>
  )
}

function MoveList({ title, icon, lines, tone }: { title: string; icon: ReactNode; lines: MoveLine[]; tone: 'in' | 'out' }) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <h4 className={cn('text-sm font-semibold', tone === 'in' ? 'text-purple-300' : 'text-slate-300')}>{title}</h4>
      </div>
      {lines.length === 0 ? (
        <p className="text-xs text-slate-500">Nothing</p>
      ) : (
        <ul className="space-y-1">
          {lines.map(l => (
            <li key={`${l.name}-${l.power}`} className="flex items-center justify-between gap-2 text-xs rounded-lg bg-slate-800/40 px-2.5 py-1.5">
              <span className="text-white truncate"><b className="font-mono">{l.count}×</b> {l.name} <span className="text-slate-500">({l.cells} cell{l.cells > 1 ? 's' : ''}{l.bonus > 0 ? ` · ${l.bonus}% BP` : ''})</span></span>
              <span className="font-mono text-slate-300 shrink-0">{formatHashrate(l.power)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── Manual racks (when no room data is pasted) ─

function ManualRacks({ racks, dbRacks, onChange }: { racks: RoomRack[]; dbRacks: Rack[]; onChange: (r: RoomRack[]) => void }) {
  const [pick, setPick] = useState('')
  const add = () => {
    const db = dbRacks.find(r => r.id === pick)
    const base = db
      ? { name: db.name, rows: Math.max(1, Math.round(db.slots / 2)), bonus: db.bonus, fromDatabase: true }
      : { name: 'Rack (8 cells)', rows: 4, bonus: 0 }
    onChange([...racks, { id: `manual_${Date.now()}`, ...base }])
  }
  return (
    <div className="space-y-2">
      {racks.map((r, i) => (
        <div key={r.id} className="flex items-center gap-2 text-xs">
          <span className="flex-1 truncate text-white">{r.name}</span>
          <label className="flex items-center gap-1 text-slate-400">
            cells
            <select
              value={r.rows * 2}
              onChange={e => onChange(racks.map((x, j) => j === i ? { ...x, rows: +e.target.value / 2 } : x))}
              className="bg-[#0f0b17] border border-slate-700 rounded-md px-1 py-0.5 text-white"
            >
              {[4, 6, 8, 10, 12].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1 text-slate-400">
            bonus %
            <input
              type="number" min={0} step="any" value={r.bonus}
              onChange={e => onChange(racks.map((x, j) => j === i ? { ...x, bonus: Math.max(0, +e.target.value || 0) } : x))}
              className="w-16 bg-[#0f0b17] border border-slate-700 rounded-md px-1.5 py-0.5 text-white"
            />
          </label>
          <button onClick={() => onChange(racks.filter((_, j) => j !== i))} className="text-slate-500 hover:text-red-400" aria-label="Remove rack">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <div className="flex gap-2">
        <select value={pick} onChange={e => setPick(e.target.value)} className="flex-1 min-w-0 bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2 py-1.5">
          <option value="">Custom rack (8 cells, 0%)</option>
          {dbRacks.map(r => <option key={r.id} value={r.id}>{r.name} · {r.slots} cells{r.bonus ? ` · +${r.bonus}%` : ''}</option>)}
        </select>
        <Button size="sm" variant="outline" onClick={add} icon={<Plus className="h-3.5 w-3.5" />}>Add rack</Button>
      </div>
    </div>
  )
}

// ── Main ──────────────────────────────────────

export function RoomOptimizer({ dbMiners, dbRacks }: { dbMiners: Miner[]; dbRacks: Rack[] }) {
  const [roomText, setRoomText] = useState(() => load(LS_ROOM))
  const [invText,  setInvText]  = useState(() => load(LS_INV))
  const [league,   setLeague]   = useState<LeagueChoice>(() => load(LS_LEAGUE))
  const [manualRacks, setManualRacks] = useState<RoomRack[]>(() => {
    try { return JSON.parse(load(LS_RACKS) || '[]') } catch { return [] }
  })
  const [submitted, setSubmitted] = useState(() => !!(load(LS_ROOM) || load(LS_INV)))
  const [viewMode, setViewMode] = useState<'room' | 'list'>(() => (load(LS_VIEW) === 'list' ? 'list' : 'room'))
  useEffect(() => { save(LS_VIEW, viewMode) }, [viewMode])
  // null = not chosen yet: use the rooms the room data says you own
  const [activeRooms, setActiveRooms] = useState<number[] | null>(() => {
    try { const v = JSON.parse(load(LS_ROOMS) || 'null'); return Array.isArray(v) ? v : null } catch { return null }
  })
  const [fillEmpty, setFillEmpty] = useState(() => load(LS_FILL) !== 'false')
  // Games + temporary power from a username fetch (null when the room was pasted by hand)
  const [extra, setExtra] = useState<ExtraPower | null>(() => {
    try { const v = JSON.parse(load(LS_EXTRA) || 'null'); return v && typeof v.games === 'number' ? v : null } catch { return null }
  })
  useEffect(() => { save(LS_EXTRA, extra ? JSON.stringify(extra) : '') }, [extra])
  // League RollerCoin itself reports for a fetched profile (it can lag the live power)
  const [profileLeague, setProfileLeague] = useState<string | null>(() => load(LS_PROFILE_LEAGUE) || null)
  useEffect(() => { save(LS_PROFILE_LEAGUE, profileLeague ?? '') }, [profileLeague])

  const applyProfile = (data: RcUserLookup) => {
    setRoomText(JSON.stringify(data.room))
    setExtra({ games: Number(data.power.games) || 0, flat: Number(data.power.temp) || 0 })
    const title = data.profile.leagueTitle
    setProfileLeague(title && LEAGUE_RANGES.some(l => l.name.toLowerCase() === title.toLowerCase())
      ? LEAGUE_RANGES.find(l => l.name.toLowerCase() === title.toLowerCase())!.name
      : null)
    setActiveRooms(null) // use the rooms this player owns
    setSubmitted(true)
  }
  useEffect(() => { save(LS_ROOMS, activeRooms ? JSON.stringify(activeRooms) : '') }, [activeRooms])
  useEffect(() => { save(LS_FILL, String(fillEmpty)) }, [fillEmpty])

  // Miner pictures: the pasted miner id first, then the database match by name
  const dbIdByName = useMemo(() => new Map(dbMiners.map(d => [d.name.toLowerCase().replace(/[^a-z0-9]/g, ''), d.id])), [dbMiners])
  const imageFor = (m: OwnedMiner) => {
    const ids = [m.imageId, dbIdByName.get(m.name.toLowerCase().replace(/[^a-z0-9]/g, ''))].filter(Boolean) as string[]
    return [...new Set(ids)].flatMap(id => [RC.minerImage(id), RC.minerImagePng(id)])
  }

  useEffect(() => { save(LS_ROOM, roomText) }, [roomText])
  useEffect(() => { save(LS_INV, invText) }, [invText])
  useEffect(() => { save(LS_LEAGUE, league) }, [league])
  useEffect(() => { save(LS_RACKS, JSON.stringify(manualRacks)) }, [manualRacks])

  // Rooms the pasted room data says you own (read even before "Find best layout")
  const ownedFromPaste = useMemo(() => {
    if (!roomText.trim()) return undefined
    try { return parseRoomJson(roomText).ownedRooms } catch { return undefined }
  }, [roomText])

  // 1. Parse (cheap, main thread)
  const input = useMemo(() => {
    if (!submitted) return null
    const warnings: string[] = []
    let room = { miners: [] as OwnedMiner[], racks: [] as RoomRack[] }
    let inventory: OwnedMiner[] = []
    try {
      if (roomText.trim()) {
        const r = parseRoomJson(roomText, dbRacks)
        room = r; warnings.push(...r.warnings)
      }
    } catch (e: any) { return { error: `Room data: ${e.message}` } }
    if (invText.trim()) {
      const r = parseInventoryText(invText, dbMiners)
      inventory = r.miners; warnings.push(...r.warnings)
      if (r.miners.length === 0) warnings.push('No miners were recognised in the inventory text.')
    }
    const ownedRooms = ownedFromPaste
    const rooms = [...(activeRooms ?? ownedRooms ?? [1])].sort((a, b) => a - b)
    if (rooms.length === 0) return { error: 'Turn on at least one room.' }

    // Your racks, each in its room (manual racks fill the active rooms in order)
    const owned: RoomRack[] = room.racks.length
      ? room.racks
      : (() => {
          const out: RoomRack[] = []; let i = 0
          for (const r of rooms) {
            for (let slot = 0; slot < ROOM_RACK_SLOTS[r] && i < manualRacks.length; slot++, i++) out.push({ ...manualRacks[i], room: r })
          }
          return out
        })()
    const racks: RoomRack[] = []
    let ownedUsed = 0
    for (const r of rooms) {
      const inRoom = owned.filter(x => (x.room ?? 1) === r).slice(0, ROOM_RACK_SLOTS[r])
      racks.push(...inRoom)
      ownedUsed += inRoom.length
      if (fillEmpty) for (let slot = inRoom.length; slot < ROOM_RACK_SLOTS[r]; slot++) racks.push(placeholderRack(r, slot))
    }
    if (racks.length === 0) return { error: 'No racks in the selected rooms: paste your room data, add racks below, or turn on "fill empty rack slots".', needsRacks: true }
    const all = [...room.miners, ...inventory]
    if (all.length === 0) return { error: 'No miners found. Paste your room data and/or inventory miners.' }
    const current = currentLayout(room.racks.length ? room.racks : owned, room.miners, extra ?? undefined)
    return {
      racks, all, current, warnings, rooms, ownedRooms,
      ownedUsed, assumedRacks: racks.length - ownedUsed,
      usesRoomRacks: room.racks.length > 0,
      dbFilled: inventory.filter(m => m.fromDatabase).length,
    }
  }, [submitted, roomText, invText, manualRacks, dbMiners, dbRacks, activeRooms, fillEmpty, ownedFromPaste, extra])

  const parsed = input && !('error' in input) ? input : null
  // Prefer the league RollerCoin reports for a fetched profile; otherwise derive it from power
  const currentLeague = (extra && profileLeague)
    ? profileLeague
    : parsed && parsed.current.totalPower > 0 ? leagueForPower(parsed.current.totalPower) : null
  const targetLeague = league === 'none' ? null : (league || currentLeague)
  const capGh = targetLeague ? leagueMaxGh(targetLeague) : Infinity

  // 2. Optimize (can be heavy: runs in a worker)
  const [best, setBest] = useState<OptimizeResult | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!parsed) { setBest(null); return }
    let cancelled = false
    setBusy(true)
    const job = { id: Date.now(), racks: parsed.racks, miners: parsed.all, capGh, extra: extra ?? undefined }
    let worker: Worker | null = null
    const done = (r: OptimizeResult) => { if (!cancelled) { setBest(r); setBusy(false) } }
    try {
      worker = new Worker(new URL('../../lib/roomOptimizer.worker.ts', import.meta.url), { type: 'module' })
      worker.onmessage = (e) => { if (e.data.result) done(e.data.result); else { setBusy(false) } }
      worker.onerror = () => { done(optimizeLayout(job.racks, job.miners, job.capGh, job.extra)) }
      worker.postMessage(job)
    } catch {
      // Workers unavailable: compute on the main thread
      setTimeout(() => done(optimizeLayout(job.racks, job.miners, job.capGh, job.extra)), 0)
    }
    return () => { cancelled = true; worker?.terminate() }
  }, [parsed, capGh, extra])

  const view = useMemo(() => {
    if (!parsed || !best) return null
    return {
      moves: diffLayouts(parsed.current, best),
      currentIds: new Set(parsed.current.placed.map(m => m.uid)),
      // the first placed copy of each miner+rarity carries its BP; later copies are duplicates
      bpCountedIds: (() => {
        const seen = new Set<string>(); const ids = new Set<string>()
        for (const r of best.racks) for (const row of r.rows) for (const m of row) {
          if (!seen.has(m.key)) { seen.add(m.key); ids.add(m.uid) }
        }
        return ids
      })(),
      totalCells: parsed.racks.reduce((s, r) => s + r.rows * 2, 0),
    }
  }, [parsed, best])

  const ok = parsed && best && view ? { ...parsed, best, ...view } : null
  const gain = ok ? ok.best.rawPower - ok.current.rawPower : 0
  const gainPct = ok && ok.current.rawPower > 0 ? (gain / ok.current.rawPower) * 100 : null
  const showManualRacks = !roomText.trim() || (input && 'needsRacks' in input)
  const capPct = ok && Number.isFinite(capGh) ? Math.min(100, (ok.best.totalPower / capGh) * 100) : null

  return (
    <div className="space-y-6">
      {/* 1. Paste */}
      <Card>
        <div className="flex items-center gap-2 mb-1">
          <ClipboardPaste className="h-5 w-5 text-purple-400" />
          <h3 className="font-display font-semibold text-lg text-white">Paste your miners</h3>
        </div>
        <p className="text-sm text-slate-400 mb-4">
          The optimizer picks the miners that give the most raw power while keeping BP as low as possible,
          so your total power stays inside your target league. Miners without a power value are looked up in the miner database.
        </p>
        <div className="mb-4 p-4 rounded-xl border border-purple-500/25 bg-purple-500/5">
          <p className="text-sm font-semibold text-slate-200 mb-2">Fetch your room by RollerCoin name</p>
          <UsernameFetch onLoaded={applyProfile} fallbackHint="You can still paste the room data manually below." />
        </div>
        <p className="text-xs text-slate-500 mb-3">…or paste the room data yourself. Your inventory isn't public, so paste it below either way.</p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div>
          <label className="block">
            <span className="text-sm font-semibold text-slate-300">Current room <span className="font-normal text-slate-500">(room data JSON)</span></span>
            <textarea
              value={roomText}
              onChange={e => { setRoomText(e.target.value); setExtra(null); setProfileLeague(null); setSubmitted(false) }}
              placeholder='{"success":true,"data":{"miners":[...],"racks":[...]}}'
              spellCheck={false}
              className="mt-1.5 w-full h-40 bg-[#0f0b17] border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
            />
          </label>
            <HowTo title="How to copy your room data">
              <li>Open <b>rollercoin.com/p/&lt;your profile name&gt;</b> (logging in is not needed).</li>
              <li>Press <b>F12</b> → <b>Network</b> → <b>Fetch/XHR</b>, type <b>room-config</b> in the Filter box, then refresh the page.</li>
              <li>Click the <b>room-config/…</b> request → <b>Response</b> → select all, copy and paste it here.</li>
            </HowTo>
          </div>
          <div>
          <label className="block">
            <span className="text-sm font-semibold text-slate-300">Inventory miners <span className="font-normal text-slate-500">(page text or inventory JSON)</span></span>
            <textarea
              value={invText}
              onChange={e => { setInvText(e.target.value); setSubmitted(false) }}
              placeholder={'Hotwire\nSize:\n1 Cells\nPower\n1.250 Eh/s\nBonus\n5 %\nQuantity:\n1\nMiner details'}
              spellCheck={false}
              className="mt-1.5 w-full h-40 bg-[#0f0b17] border border-slate-700 rounded-xl text-xs font-mono text-slate-200 p-3 focus:outline-none focus:border-purple-500 resize-y placeholder:text-slate-600"
            />
          </label>
            <HowTo title="How to copy your inventory">
              <li>Easiest: on rollercoin.com open <b>Storage → Inventory → Miners</b>, select the miner list text and paste it here.</li>
              <li>Exact data: press <b>F12</b> → <b>Network</b> → <b>Fetch/XHR</b>, filter <b>inventory</b>, click <b>Miners</b> on the page, then copy the <b>Response</b> of <b>storage/inventory/miners…</b>.</li>
              <li>Only copy the <b>Response</b>. Never share the request headers: they contain your login token.</li>
            </HowTo>
          </div>
        </div>

        {showManualRacks && (
          <div className="mt-4 p-4 rounded-xl border border-slate-700/60 bg-slate-900/30">
            <p className="text-sm font-semibold text-slate-300 mb-1">Your racks</p>
            <p className="text-xs text-slate-500 mb-3">Without room data, add the racks you own so the optimizer knows how much space you have.</p>
            <ManualRacks racks={manualRacks} dbRacks={dbRacks} onChange={setManualRacks} />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-300">Rooms:</span>
            {ROOM_NUMBERS.map(n => {
              const shown = activeRooms ?? ownedFromPaste ?? [1]
              const on = shown.includes(n)
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  title={`Room ${n} · ${ROOM_RACK_SLOTS[n]} rack slots · click to turn ${on ? 'off' : 'on'}`}
                  onClick={() => {
                    const next = on ? shown.filter(x => x !== n) : [...shown, n].sort((a, b) => a - b)
                    setActiveRooms(next)
                  }}
                  className={cn(
                    'h-10 w-10 rounded-lg border font-display font-bold text-base transition-all',
                    on
                      ? 'bg-purple-500/25 border-purple-400/70 text-white shadow-[0_0_12px_rgba(168,85,247,0.35)]'
                      : 'bg-slate-900/50 border-slate-700 text-slate-500 hover:text-slate-300 hover:border-slate-500',
                  )}
                >
                  {n}
                </button>
              )
            })}
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-300 cursor-pointer select-none">
            <input type="checkbox" checked={fillEmpty} onChange={e => setFillEmpty(e.target.checked)} className="h-4 w-4 accent-purple-500" />
            Fill empty rack slots with Regular Rack 8 <span className="text-slate-500">(8 cells, 0%)</span>
          </label>
          {parsed && (
            <span className="text-xs text-slate-500">
              {parsed.rooms.length} room{parsed.rooms.length > 1 ? 's' : ''} · {parsed.racks.length} racks
              ({parsed.ownedUsed} yours{parsed.assumedRacks ? ` + ${parsed.assumedRacks} assumed` : ''})
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-end gap-3 mt-4">
          <label className="block">
            <span className="text-xs font-semibold text-slate-400 flex items-center gap-1"><Target className="h-3.5 w-3.5" /> Target league</span>
            <select
              value={league}
              onChange={e => setLeague(e.target.value)}
              className="mt-1 bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white px-3 py-2 focus:outline-none focus:border-purple-500 min-w-[15rem]"
            >
              <option value="">Stay in my current league{currentLeague ? ` (${currentLeague})` : ''}</option>
              {LEAGUE_RANGES.map((l, i) => {
                const next = LEAGUE_RANGES[i + 1]
                return (
                  <option key={l.name} value={l.name}>
                    {l.name} · max {next ? formatHashrate(next.minGh - 1) : 'no limit'}
                  </option>
                )
              })}
              <option value="none">No limit (highest raw power)</option>
            </select>
          </label>
          <Button onClick={() => setSubmitted(true)} icon={<Sparkles className="h-4 w-4" />} disabled={!roomText.trim() && !invText.trim()}>
            Find best layout
          </Button>
          {(roomText || invText) && (
            <Button variant="ghost" onClick={() => { setRoomText(''); setInvText(''); setExtra(null); setProfileLeague(null); setSubmitted(false) }}>Clear</Button>
          )}
        </div>
      </Card>

      {input && 'error' in input && (
        <Card className="border-amber-500/30">
          <p className="text-sm text-amber-300 flex items-start gap-2"><AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />{input.error}</p>
        </Card>
      )}

      {parsed && busy && (
        <div className="flex justify-center py-10"><Spinner size="lg" label="Calculating the best layout…" /></div>
      )}

      {ok && !busy && (
        <>
          {/* 2. Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat
              label="Raw power"
              value={formatHashrate(ok.best.rawPower)}
              sub={`now ${formatHashrate(ok.current.rawPower)}`}
              accent
            />
            <Stat
              label="Raw power gain"
              value={gain > 0 ? `+${formatHashrate(gain)}` : gain < 0 ? `−${formatHashrate(-gain)}` : 'No change'}
              sub={gainPct != null && gain !== 0 ? `${gain > 0 ? '+' : ''}${gainPct.toFixed(1)}%` : undefined}
            />
            <Stat
              label="BP (placed miners)"
              value={`${ok.best.bpPercent.toFixed(2)}%`}
              sub={`now ${ok.current.bpPercent.toFixed(2)}%`}
            />
            <Stat
              label="Total power"
              value={formatHashrate(ok.best.totalPower)}
              sub={ok.best.totalPower === ok.current.totalPower && currentLeague ? currentLeague : leagueForPower(ok.best.totalPower)}
            />
          </div>

          {/* League headroom */}
          {targetLeague && capPct != null && (
            <Card padding="sm">
              <div className="flex items-center justify-between gap-3 text-xs mb-2 flex-wrap">
                <span className="text-slate-300 font-semibold">Target: {targetLeague}</span>
                <span className="text-slate-400 font-mono">{formatHashrate(ok.best.totalPower)} / {formatHashrate(capGh)}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-purple-600 to-fuchsia-400" style={{ width: `${capPct}%` }} />
              </div>
              <p className="text-xs text-slate-500 mt-2">
                {formatHashrate(Math.max(0, capGh - ok.best.totalPower))} left before {LEAGUE_RANGES[LEAGUE_RANGES.findIndex(l => l.name === targetLeague) + 1]?.name ?? 'the next league'}
              </p>
            </Card>
          )}

          <div className="space-y-1.5 text-xs">
            <p className="text-slate-400 flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
              Total = (raw + games) × (1 + BP%) + rack bonus{extra ? ' + temporary power' : ''}. BP counts each miner+rarity once and only from placed miners; a rack's % applies only to the raw power of miners on that rack.
              {extra ? ` Games ${formatHashrate(extra.games)} and temporary ${formatHashrate(extra.flat)} power come from the fetched profile.` : ' Games power is 0 unless the room was fetched by name.'}
            </p>
            {ok.best.heldBackForBp.length > 0 && targetLeague && (
              <p className="text-slate-300 flex items-start gap-1.5">
                <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-fuchsia-400" />
                Kept in inventory to stay in {targetLeague}: {ok.best.heldBackForBp.join(', ')}
              </p>
            )}
            {ok.best.freeCells > 0 && (
              <p className="text-slate-400 flex items-start gap-1.5">
                <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />
                {ok.best.freeCells} cell{ok.best.freeCells > 1 ? 's' : ''} left empty{Number.isFinite(capGh) ? ' — filling them would pass the league limit or no miner fits' : ''}.
              </p>
            )}
            {ok.dbFilled > 0 && (
              <p className="text-slate-400 flex items-start gap-1.5"><Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-purple-400" />{ok.dbFilled} inventory miner(s) had no power in the paste and used the miner database.</p>
            )}
            {ok.warnings.map((w, i) => (
              <p key={i} className="text-amber-300/90 flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />{w}</p>
            ))}
          </div>

          {/* 3. Moves */}
          <Card>
            <div className="flex items-center gap-2 mb-4">
              <Trophy className="h-5 w-5 text-purple-400" />
              <h3 className="font-display font-semibold text-lg text-white">What to change</h3>
            </div>
            {ok.moves.place.length === 0 && ok.moves.remove.length === 0 ? (
              <p className="text-sm text-slate-400">Your room is already the best layout for this target.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <MoveList title="Put on racks" tone="in" icon={<ArrowDownToLine className="h-4 w-4 text-purple-400" />} lines={ok.moves.place} />
                <MoveList title="Take off racks (to inventory)" tone="out" icon={<ArrowUpFromLine className="h-4 w-4 text-slate-400" />} lines={ok.moves.remove} />
              </div>
            )}
          </Card>

          {/* 4. Layout */}
          <div>
            <div className="flex items-center gap-2 mb-3 flex-wrap">
              <Zap className="h-4 w-4 text-purple-400" />
              <h3 className="font-display font-semibold text-white">Best layout</h3>
              <div className="ml-auto inline-flex p-0.5 rounded-lg bg-slate-900/60 border border-slate-700/60 text-xs" role="tablist" aria-label="Layout view">
                {(['room', 'list'] as const).map(v => (
                  <button
                    key={v}
                    role="tab"
                    aria-selected={viewMode === v}
                    onClick={() => setViewMode(v)}
                    className={cn('px-3 py-1 rounded-md font-medium transition-colors', viewMode === v ? 'bg-purple-500/20 text-purple-300' : 'text-slate-400 hover:text-white')}
                  >
                    {v === 'room' ? 'Room view' : 'List view'}
                  </button>
                ))}
              </div>
            </div>
            {viewMode === 'room' ? (
              <Card padding="sm" className="overflow-x-auto">
                <p className="text-xs text-slate-500 mb-4">
                  Hover a miner for details · <span className="text-purple-300">purple glow</span> = moved in from inventory · badge = rarity
                </p>
                <div className="space-y-8">
                  {ok.rooms.map(n => {
                    const racksHere = ok.best.racks.filter(r => (r.rack.room ?? 1) === n)
                    const raw = racksHere.reduce((sum, r) => sum + r.rawPower, 0)
                    return (
                      <section key={n}>
                        <div className="flex items-baseline gap-3 mb-3 border-b border-slate-700/50 pb-2">
                          <h4 className="font-display font-bold text-white">Room {n}</h4>
                          <span className="text-xs text-slate-500">{racksHere.length}/{ROOM_RACK_SLOTS[n]} rack slots</span>
                          <span className="ml-auto text-xs font-mono text-purple-300">{formatHashrate(raw)}</span>
                        </div>
                        {racksHere.length === 0 ? (
                          <p className="text-xs text-slate-500">No racks in this room. Turn on "fill empty rack slots" or place racks here in the game.</p>
                        ) : (
                          <div
                            className="flex flex-wrap md:grid gap-x-5 gap-y-6 pt-2 md:w-max"
                            // same grid as the game: room 1 is 4 racks wide, rooms 2-4 are 6 wide (3 rows)
                            style={{ gridTemplateColumns: `repeat(${ROOM_RACK_SLOTS[n] / 3}, 150px)` }}
                          >
                            {racksHere.map(r => (
                              <RoomRackView key={r.rack.id} layout={r} currentIds={ok.currentIds} bpCountedIds={ok.bpCountedIds} imageFor={imageFor} />
                            ))}
                          </div>
                        )}
                      </section>
                    )
                  })}
                </div>
              </Card>
            ) : (
              <>
                <p className="text-xs text-slate-500 mb-3"><span className="text-purple-300">new</span> = moved in from inventory · <span className="text-slate-400">(dup)</span> = duplicate, its BP is only counted once</p>
                <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
                  {ok.best.racks.map(r => <RackView key={r.rack.id} layout={r} currentIds={ok.currentIds} bpCountedIds={ok.bpCountedIds} />)}
                </div>
              </>
            )}
          </div>

          {ok.best.unplaced.length > 0 && (
            <Card padding="sm">
              <p className="text-sm font-semibold text-slate-300 mb-2">Stays in inventory ({ok.best.unplaced.length})</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(
                  ok.best.unplaced.reduce<Record<string, { n: number; p: number; b: number }>>((acc, m) => {
                    const k = `${m.name}|${m.power}`; acc[k] = { n: (acc[k]?.n ?? 0) + 1, p: m.power, b: m.bonus }; return acc
                  }, {}),
                ).sort((a, b) => b[1].p - a[1].p).map(([k, { n, p, b }]) => (
                  <span key={k} className="text-xs rounded-md bg-slate-800/60 border border-slate-700/60 px-2 py-1 text-slate-300">
                    {n}× {k.split('|')[0]} <span className="text-slate-500 font-mono">{formatHashrate(p)}{b > 0 ? ` · ${b}%` : ''}</span>
                  </span>
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  )
}
