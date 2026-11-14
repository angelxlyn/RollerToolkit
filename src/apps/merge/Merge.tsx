import { useState } from 'react'
import { Cpu, Puzzle, Flame } from 'lucide-react'
import { FORGE_DISCOUNTS } from '../../constants'
import { cn } from '../../lib/utils'
import PartsCalculator from './parts/PartsCalculator'
import MinerMerge from './miners/MinerMerge'

const TABS = [
  { id: 'parts',  label: 'Parts',  icon: Puzzle },
  { id: 'miners', label: 'Miners', icon: Cpu },
] as const
type TabId = typeof TABS[number]['id']

const LS_FORGE = 'roller_forge_level'
const FORGE_LEVELS = [1, 2, 3, 4, 5]

function loadForge() {
  try { const n = parseInt(localStorage.getItem(LS_FORGE) ?? '', 10); return n >= 1 && n <= 5 ? n : 1 } catch { return 1 }
}

/** Merge page: parts merging today, miner merging once the recipe data is in. */
export default function Merge() {
  // each Merge window keeps its own tab
  const [tab, setTab] = useState<TabId>('parts')
  // Shared by parts and miner merging
  const [forgeLevel, setForgeLevel] = useState(loadForge)
  const changeForge = (lvl: number) => {
    setForgeLevel(lvl)
    try { localStorage.setItem(LS_FORGE, String(lvl)) } catch { /* storage unavailable */ }
  }
  const discount = FORGE_DISCOUNTS[forgeLevel] ?? 0

  return (
    <div className="space-y-6">
      <div className="max-w-7xl mx-auto px-1 sm:px-4 flex flex-wrap items-center gap-3">
        <div role="tablist" aria-label="What to merge" className="inline-flex gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800">
          {TABS.map(t => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all',
                  active
                    ? 'bg-purple-500/20 text-white border border-purple-400/50 shadow-[0_0_12px_rgba(168,85,247,0.25)]'
                    : 'text-slate-400 hover:text-white border border-transparent',
                )}
              >
                <Icon className="h-4 w-4" />{t.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
            <Flame className="h-4 w-4 text-orange-400" />Forge level
          </span>
          <div role="radiogroup" aria-label="Forge level" className="inline-flex gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800">
            {FORGE_LEVELS.map(lvl => (
              <button
                key={lvl}
                type="button"
                role="radio"
                aria-checked={forgeLevel === lvl}
                onClick={() => changeForge(lvl)}
                title={FORGE_DISCOUNTS[lvl] ? `${(FORGE_DISCOUNTS[lvl] * 100).toFixed(0)}% off parts and merge fees` : 'No discount'}
                className={cn(
                  'min-w-[44px] px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all',
                  forgeLevel === lvl ? 'bg-purple-500 text-white shadow-md' : 'text-slate-400 hover:text-white',
                )}
              >Lvl {lvl}</button>
            ))}
          </div>
          {discount > 0 && (
            <span className="text-[10px] font-mono font-bold text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/30">
              −{(discount * 100).toFixed(0)}% parts &amp; merge fees
            </span>
          )}
        </div>
      </div>

      {/* both tabs share the forge level above */}
      {tab === 'parts' ? <PartsCalculator forgeLevel={forgeLevel} /> : <MinerMerge forgeLevel={forgeLevel} />}
    </div>
  )
}
