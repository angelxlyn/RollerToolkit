import React, { useState, useCallback } from 'react'
import { motion } from 'framer-motion'
import {
  Monitor, Plus, Trash2, BarChart3,
  RefreshCw, Search, X, Zap, Sparkles, LayoutGrid,
} from 'lucide-react'
import { Card }        from '../components/ui/Card'
import { Button }      from '../components/ui/Button'
import { Badge }       from '../components/ui/Badge'
import { Spinner }     from '../components/ui/Spinner'
import { ErrorState }  from '../components/ui/ErrorState'
import { RoomOptimizer } from '../components/simulator/RoomOptimizer'
import { cn }          from '../lib/utils'
import { useMiners }   from '../hooks/useMiners'
import { useRacks }    from '../hooks/useRacks'
import { useSets }     from '../hooks/useSets'
import { RC }          from '../lib/utils'
import type { Miner, Rack, MinerSet, PlacedRack, PlacedMiner } from '../types'

const RARITY_KEYS = ['common','uncommon','rare','epic','legendary','unreal','legacy'] as const

// ── Smart Gh/s formatter (3 decimal places) ───
function formatHashrate(gh: number): string {
  if (gh <= 0)     return '0 Gh/s'
  if (gh >= 1e12)  return `${(gh / 1e12).toFixed(3)} Zh/s`
  if (gh >= 1e9)   return `${(gh / 1e9).toFixed(3)} Eh/s`
  if (gh >= 1e6)   return `${(gh / 1e6).toFixed(3)} Ph/s`
  if (gh >= 1_000) return `${(gh / 1_000).toFixed(3)} Th/s`
  return `${gh.toFixed(3)} Gh/s`
}

// ── Set bonus calculation ─────────────────────
function calcSetBonus(
  placedRack: PlacedRack,
  racks:      Rack[],
  sets:       MinerSet[],
): { power: number; bonus: number; level: number; setName: string } | null {
  const rack = racks.find(r => r.id === placedRack.rackId)
  if (!rack?.set_id) return null
  const set = sets.find(s => s.id === rack.set_id)
  if (!set) return null

  const count = placedRack.miners.filter(Boolean).length

  const levels = [
    { n: set.l4_miners, level: 4, power: set.l4_power, bonus: set.l4_bonus },
    { n: set.l3_miners, level: 3, power: set.l3_power, bonus: set.l3_bonus },
    { n: set.l2_miners, level: 2, power: set.l2_power, bonus: set.l2_bonus },
    { n: set.l1_miners, level: 1, power: set.l1_power, bonus: set.l1_bonus },
  ]
  for (const lvl of levels) {
    if (lvl.n != null && count >= lvl.n) {
      return { level: lvl.level, setName: set.name, power: lvl.power ?? 0, bonus: lvl.bonus ?? 0 }
    }
  }
  return null
}

// ── Miner slot ────────────────────────────────
function MinerSlot({ miner, onPlace, onRemove }: {
  miner: PlacedMiner | null
  onPlace:  () => void
  onRemove: () => void
}) {
  const [imgError, setImgError] = useState(false)

  if (!miner) {
    return (
      <button
        onClick={onPlace}
        className="aspect-square rounded-lg border-2 border-dashed border-slate-700 hover:border-purple-500/50 hover:bg-purple-500/5 transition-all duration-200 flex items-center justify-center text-slate-600 hover:text-purple-400"
      >
        <Plus className="h-4 w-4" />
      </button>
    )
  }

  const RARITY_DOT: Record<string, string> = {
    common: 'bg-slate-400', uncommon: 'bg-green-400', rare: 'bg-blue-400',
    epic: 'bg-purple-400', legendary: 'bg-amber-400', unreal: 'bg-red-400', legacy: 'bg-rose-300',
  }

  return (
    <div className="aspect-square rounded-lg border border-slate-600 bg-slate-800/50 relative group overflow-hidden">
      <div className="w-full h-full flex items-center justify-center p-1">
        {!imgError ? (
          <img src={RC.minerImage(miner.minerId)} alt="" className="w-full h-full object-contain" onError={() => setImgError(true)} />
        ) : (
          <span className="text-xl">⛏️</span>
        )}
      </div>
      <div className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <button onClick={onRemove} className="text-red-400 hover:text-red-300">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
      <div className={`absolute top-1 right-1 h-2 w-2 rounded-full ${RARITY_DOT[miner.rarity] ?? 'bg-slate-400'}`} />
      {/* Power tooltip */}
      <div className="absolute bottom-0 left-0 right-0 bg-black/80 text-[9px] text-center text-slate-300 py-0.5 opacity-0 group-hover:opacity-100 transition-opacity truncate px-1">
        {formatHashrate(miner.power)}
      </div>
    </div>
  )
}

// ── Rack card ─────────────────────────────────
function RackCard({ placedRack, racks, sets, onAddMiner, onRemoveMiner, onRemoveRack }: {
  placedRack:    PlacedRack
  racks:         Rack[]
  sets:          MinerSet[]
  onAddMiner:    (rackInstanceId: string, slotIndex: number) => void
  onRemoveMiner: (rackInstanceId: string, slotIndex: number) => void
  onRemoveRack:  (rackInstanceId: string) => void
}) {
  const rack     = racks.find(r => r.id === placedRack.rackId)
  const setBonus = calcSetBonus(placedRack, racks, sets)
  const [imgError, setImgError] = useState(false)
  if (!rack) return null

  const slots      = Array.from({ length: placedRack.slotCount })
  const rackPower  = placedRack.miners.filter(Boolean).reduce((s, m) => s + (m?.power ?? 0), 0)

  return (
    <Card padding="sm" className={setBonus ? 'border-green-500/30' : ''}>
      <div className="flex items-center gap-3 mb-3">
        <div className="h-10 w-10 rounded-lg bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden border border-slate-700">
          {!imgError ? (
            <img src={RC.rackImage(rack.id)} alt={rack.name} className="h-9 w-9 object-contain" onError={() => setImgError(true)} />
          ) : <span className="text-lg">🗄️</span>}
        </div>
        <div className="flex-1 min-w-0">
          <h4 className="text-sm font-medium text-white truncate">{rack.name}</h4>
          <div className="flex items-center gap-2 flex-wrap mt-0.5">
            <span className="text-xs text-slate-400">{rack.slots} slots</span>
            {rack.bonus > 0 && <span className="text-xs text-purple-400">+{rack.bonus}% rack bonus</span>}
            {rackPower > 0 && <span className="text-xs text-slate-400">{formatHashrate(rackPower)}</span>}
            {setBonus && <span className="text-xs text-green-400 font-medium">Set Lv.{setBonus.level} ✓</span>}
          </div>
        </div>
        <button onClick={() => onRemoveRack(placedRack.instanceId)} className="text-slate-500 hover:text-red-400 transition-colors shrink-0">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className={`grid gap-2 ${rack.slots === 6 ? 'grid-cols-3' : 'grid-cols-4'}`}>
        {slots.map((_, idx) => (
          <MinerSlot
            key={idx}
            miner={placedRack.miners[idx] ?? null}
            onPlace={() => onAddMiner(placedRack.instanceId, idx)}
            onRemove={() => onRemoveMiner(placedRack.instanceId, idx)}
          />
        ))}
      </div>

      {setBonus && (setBonus.power > 0 || setBonus.bonus > 0) && (
        <div className="mt-3 px-3 py-2 rounded-lg bg-green-900/20 border border-green-700/30 text-xs">
          <span className="text-green-400 font-medium">Set Bonus: {setBonus.setName} (Lv.{setBonus.level})</span>
          {setBonus.power > 0 && <span className="text-slate-300 ml-2">+{formatHashrate(setBonus.power)}</span>}
          {setBonus.bonus > 0 && <span className="text-slate-300 ml-2">+{setBonus.bonus}%</span>}
        </div>
      )}
    </Card>
  )
}

// ── Miner picker ──────────────────────────────
function MinerPicker({ miners, onSelect, onClose }: {
  miners:   Miner[]
  onSelect: (miner: Miner, rarity: string) => void
  onClose:  () => void
}) {
  const [query, setQuery] = useState('')
  const filtered = miners.filter(m => !query || m.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-lg bg-[#1a1328] border border-slate-700/50 rounded-2xl overflow-hidden shadow-2xl max-h-[80vh] flex flex-col"
      >
        <div className="p-4 border-b border-slate-700/50 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input autoFocus type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search miners..." className="w-full bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white pl-9 pr-4 py-2 focus:outline-none focus:border-purple-500" />
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto flex-1">
          {filtered.map(miner => {
            const avail = RARITY_KEYS.filter(r => miner[r].power != null)
            return (
              <div key={miner.id} className="border-b border-slate-700/30 last:border-0">
                <div className="flex items-center gap-3 px-4 py-3">
                  <img src={RC.minerImage(miner.id)} alt={miner.name} className="h-10 w-10 object-contain shrink-0" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-white truncate">{miner.name}</p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {avail.map(r => (
                        <button key={r} onClick={() => onSelect(miner, r)}
                          className="text-[10px] px-2 py-0.5 rounded border border-slate-600 text-slate-400 hover:border-purple-500 hover:text-purple-400 transition-all"
                        >
                          {r.charAt(0).toUpperCase() + r.slice(1)}
                          {miner[r].power != null && ` · ${formatHashrate(miner[r].power!)}`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </motion.div>
    </div>
  )
}

// ── Rack picker ───────────────────────────────
function RackPicker({ racks, onSelect, onClose }: {
  racks:    Rack[]
  onSelect: (rack: Rack) => void
  onClose:  () => void
}) {
  const [query, setQuery] = useState('')
  const filtered = racks.filter(r => !query || r.name.toLowerCase().includes(query.toLowerCase()))

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 40 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-lg bg-[#1a1328] border border-slate-700/50 rounded-2xl overflow-hidden shadow-2xl max-h-[80vh] flex flex-col"
      >
        <div className="p-4 border-b border-slate-700/50 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input autoFocus type="text" value={query} onChange={e => setQuery(e.target.value)} placeholder="Search racks..." className="w-full bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white pl-9 pr-4 py-2 focus:outline-none focus:border-purple-500" />
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-white"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto flex-1">
          {filtered.map(rack => (
            <button key={rack.id} onClick={() => onSelect(rack)}
              className="w-full flex items-center gap-3 px-4 py-3 border-b border-slate-700/30 last:border-0 hover:bg-slate-800/50 transition-colors text-left"
            >
              <img src={RC.rackImage(rack.id)} alt={rack.name} className="h-10 w-10 object-contain shrink-0" onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
              <div>
                <p className="text-sm font-medium text-white">{rack.name}</p>
                <p className="text-xs text-slate-400">
                  {rack.slots} slots
                  {rack.bonus > 0 && ` · +${rack.bonus}% bonus`}
                  {rack.set_id && ` · ${rack.set_id} set`}
                </p>
              </div>
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  )
}

// ── Stats sidebar ─────────────────────────────
function StatsSidebar({ placedRacks, racks, sets }: {
  placedRacks: PlacedRack[]
  racks:       Rack[]
  sets:        MinerSet[]
}) {
  let totalRawPower  = 0   // Gh/s
  let totalBonusPct  = 0
  const rackBonuses: { name: string; bonus: number }[] = []
  const setBonuses:  { setName: string; level: number; power: number; bonus: number }[] = []

  for (const pr of placedRacks) {
    const rack = racks.find(r => r.id === pr.rackId)
    if (!rack) continue

    if (rack.bonus > 0) {
      rackBonuses.push({ name: rack.name, bonus: rack.bonus })
      totalBonusPct += rack.bonus
    }

    for (const pm of pr.miners.filter(Boolean) as PlacedMiner[]) {
      totalRawPower += pm.power   // already in Gh/s
      totalBonusPct += pm.bonus
    }

    const sb = calcSetBonus(pr, racks, sets)
    if (sb) {
      setBonuses.push(sb)
      totalRawPower += sb.power   // set power bonus also in Gh/s
      totalBonusPct += sb.bonus
    }
  }

  const totalPower = totalRawPower * (1 + totalBonusPct / 100)
  const placedCount = placedRacks.reduce((s, r) => s + r.miners.filter(Boolean).length, 0)

  return (
    <div className="space-y-4">
      {/* Main stats */}
      <Card padding="sm">
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 className="h-4 w-4 text-purple-400" />
          <h3 className="font-display font-semibold text-white text-sm">Room Stats</h3>
        </div>
        <div className="space-y-3">
          <div>
            <p className="text-xs text-slate-400 mb-0.5">Total Power</p>
            <p className="font-display font-bold text-2xl text-purple-400">{formatHashrate(totalPower)}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-800/50 rounded-lg p-2">
              <p className="text-xs text-slate-500">Raw Power</p>
              <p className="text-sm font-medium text-white">{formatHashrate(totalRawPower)}</p>
            </div>
            <div className="bg-slate-800/50 rounded-lg p-2">
              <p className="text-xs text-slate-500">Total Bonus</p>
              <p className="text-sm font-medium text-green-400">+{totalBonusPct.toFixed(2)}%</p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="bg-slate-800/50 rounded-lg p-2">
              <p className="text-xs text-slate-500">Racks</p>
              <p className="text-sm font-medium text-white">{placedRacks.length}</p>
            </div>
            <div className="bg-slate-800/50 rounded-lg p-2">
              <p className="text-xs text-slate-500">Miners</p>
              <p className="text-sm font-medium text-white">{placedCount}</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Rack bonuses */}
      {rackBonuses.length > 0 && (
        <Card padding="sm">
          <h4 className="text-xs font-medium text-slate-400 mb-2 uppercase tracking-wide">Rack Bonuses</h4>
          <div className="space-y-1.5">
            {rackBonuses.map((rb, i) => (
              <div key={i} className="flex items-center justify-between text-xs">
                <span className="text-slate-300 truncate">{rb.name}</span>
                <span className="text-purple-400 font-medium shrink-0 ml-2">+{rb.bonus}%</span>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Set bonuses */}
      {setBonuses.length > 0 && (
        <Card padding="sm" className="border-green-500/20">
          <h4 className="text-xs font-medium text-green-400 mb-2 uppercase tracking-wide">Active Set Bonuses</h4>
          <div className="space-y-2">
            {setBonuses.map((sb, i) => (
              <div key={i} className="p-2 rounded-lg bg-green-900/20 border border-green-700/30">
                <p className="text-xs font-medium text-white">{sb.setName}</p>
                <p className="text-xs text-slate-400">Level {sb.level}</p>
                {sb.power > 0 && <p className="text-xs text-green-400 mt-0.5">+{formatHashrate(sb.power)}</p>}
                {sb.bonus > 0 && <p className="text-xs text-green-400">+{sb.bonus}%</p>}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Empty state */}
      {placedRacks.length === 0 && (
        <Card padding="sm">
          <div className="flex flex-col items-center gap-2 py-4 text-center">
            <Zap className="h-8 w-8 text-slate-600" />
            <p className="text-xs text-slate-500">Add racks and miners to see your room stats</p>
          </div>
        </Card>
      )}
    </div>
  )
}

// ── Main page ─────────────────────────────────
export default function RoomSimulator() {
  const { miners, loading: minersLoading, error: minersError, refetch: refetchMiners } = useMiners()
  const { racks,  loading: racksLoading,  error: racksError,  refetch: refetchRacks  } = useRacks()
  const { sets                           } = useSets()

  const [tab,             setTab]             = useState<'optimizer' | 'manual'>(() => {
    try { return localStorage.getItem('roller_toolkit_simulator_tab') === 'manual' ? 'manual' : 'optimizer' } catch { return 'optimizer' }
  })
  const [placedRacks,     setPlacedRacks]     = useState<PlacedRack[]>([])
  const [showRackPicker,  setShowRackPicker]  = useState(false)
  const [showMinerPicker, setShowMinerPicker] = useState(false)
  const [pendingSlot,     setPendingSlot]     = useState<{ rackInstanceId: string; slotIndex: number } | null>(null)

  const addRack = useCallback((rack: Rack) => {
    setPlacedRacks(prev => [...prev, {
      instanceId: `${rack.id}_${Date.now()}`,
      rackId:     rack.id,
      slotCount:  rack.slots,
      bonus:      rack.bonus,
      miners:     Array(rack.slots).fill(null),
      setBonus:   0,
    }])
    setShowRackPicker(false)
  }, [])

  const removeRack = useCallback((instanceId: string) => {
    setPlacedRacks(prev => prev.filter(r => r.instanceId !== instanceId))
  }, [])

  const openMinerPicker = useCallback((rackInstanceId: string, slotIndex: number) => {
    setPendingSlot({ rackInstanceId, slotIndex })
    setShowMinerPicker(true)
  }, [])

  const placeMiner = useCallback((miner: Miner, rarity: string) => {
    if (!pendingSlot) return
    const rarityData = miner[rarity as keyof Miner] as any
    setPlacedRacks(prev => prev.map(r => {
      if (r.instanceId !== pendingSlot.rackInstanceId) return r
      const newMiners = [...r.miners]
      newMiners[pendingSlot.slotIndex] = {
        instanceId: `${miner.id}_${Date.now()}`,
        minerId:    miner.id,
        rarity,
        power: rarityData?.power ?? 0,   // stored in Gh/s
        bonus: rarityData?.bonus ?? 0,
      }
      return { ...r, miners: newMiners }
    }))
    setShowMinerPicker(false)
    setPendingSlot(null)
  }, [pendingSlot])

  const removeMiner = useCallback((rackInstanceId: string, slotIndex: number) => {
    setPlacedRacks(prev => prev.map(r => {
      if (r.instanceId !== rackInstanceId) return r
      const newMiners = [...r.miners]
      newMiners[slotIndex] = null
      return { ...r, miners: newMiners }
    }))
  }, [])

  const switchTab = (t: 'optimizer' | 'manual') => {
    setTab(t)
    try { localStorage.setItem('roller_toolkit_simulator_tab', t) } catch { /* storage unavailable */ }
  }

  const tabs = (
    <div className="inline-flex p-1 rounded-xl bg-slate-900/60 border border-slate-700/60" role="tablist">
      {([
        ['optimizer', 'Optimizer', Sparkles],
        ['manual', 'Manual Builder', LayoutGrid],
      ] as const).map(([id, label, Icon]) => (
        <button
          key={id}
          role="tab"
          aria-selected={tab === id}
          onClick={() => switchTab(id)}
          className={cn(
            'flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors',
            tab === id ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' : 'text-slate-400 hover:text-white border border-transparent',
          )}
        >
          <Icon className="h-4 w-4" />{label}
        </button>
      ))}
    </div>
  )

  if (tab === 'optimizer') {
    return (
      <div className="space-y-6">
        {tabs}
        {(minersLoading || racksLoading) && (
          <p className="text-xs text-slate-500">Loading the miner database… you can paste in the meantime.</p>
        )}
        {(minersError || racksError) && (
          <p className="text-xs text-amber-300/90">
            Miner database unavailable ({minersError ?? racksError}). Miners must include their power in the paste.{' '}
            <button className="underline hover:text-amber-200" onClick={() => { refetchMiners(); refetchRacks() }}>Retry</button>
          </p>
        )}
        <RoomOptimizer dbMiners={miners} dbRacks={racks} />
      </div>
    )
  }

  if (minersLoading || racksLoading) {
    return <div className="space-y-6">{tabs}<div className="flex justify-center py-24"><Spinner size="xl" label="Loading simulator data..." /></div></div>
  }

  if (minersError || racksError) {
    return (
      <div className="space-y-6">
        {tabs}
        <ErrorState
          title="Could not load simulator data"
          message={minersError ?? racksError}
          onRetry={() => { refetchMiners(); refetchRacks() }}
        />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {tabs}

      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-2">
          <Monitor className="h-5 w-5 text-purple-400" />
          <h2 className="font-display font-bold text-xl text-white">Room Simulator</h2>
          <Badge variant="default">{placedRacks.length} rack{placedRacks.length !== 1 ? 's' : ''}</Badge>
        </div>
        <div className="flex gap-2">
          {placedRacks.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setPlacedRacks([])} icon={<RefreshCw className="h-4 w-4" />}>
              Clear All
            </Button>
          )}
          <Button size="sm" onClick={() => setShowRackPicker(true)} icon={<Plus className="h-4 w-4" />}>
            Add Rack
          </Button>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row gap-6">
        {/* Main grid */}
        <div className="flex-1 min-w-0 space-y-4">
          {placedRacks.length === 0 ? (
            <Card>
              <div className="flex flex-col items-center gap-4 py-16 text-center">
                <div className="h-16 w-16 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
                  <Monitor className="h-8 w-8 text-purple-400" />
                </div>
                <div>
                  <h3 className="font-display font-semibold text-white mb-1">No Racks Placed</h3>
                  <p className="text-slate-400 text-sm max-w-xs">Start by adding a rack, then fill it with miners. Set bonuses will be detected automatically.</p>
                </div>
                <Button onClick={() => setShowRackPicker(true)} icon={<Plus className="h-4 w-4" />}>
                  Add First Rack
                </Button>
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {placedRacks.map(pr => (
                <RackCard
                  key={pr.instanceId}
                  placedRack={pr}
                  racks={racks}
                  sets={sets}
                  onAddMiner={openMinerPicker}
                  onRemoveMiner={removeMiner}
                  onRemoveRack={removeRack}
                />
              ))}
            </div>
          )}
        </div>

        {/* Stats sidebar */}
        <div className="xl:w-72 shrink-0">
          <StatsSidebar placedRacks={placedRacks} racks={racks} sets={sets} />
        </div>
      </div>

      {showRackPicker  && <RackPicker  racks={racks}   onSelect={addRack}   onClose={() => setShowRackPicker(false)} />}
      {showMinerPicker && <MinerPicker miners={miners} onSelect={placeMiner} onClose={() => { setShowMinerPicker(false); setPendingSlot(null) }} />}
    </div>
  )
}