import { useState } from 'react'
import partsIcon from '../../assets/icons/parts.svg'
import minersIcon from '../../assets/icons/miners.svg'
import forgeIcon from '../../assets/icons/forge.svg'
import { FORGE_DISCOUNTS } from '../../constants'
import { cn } from '../../lib/utils'
import PartsCalculator from './parts/PartsCalculator'
import MinerMerge from './miners/MinerMerge'

const TABS = [
  { id: 'parts',  label: 'Parts',  icon: partsIcon },    // src/assets/icons
  { id: 'miners', label: 'Miners', icon: minersIcon },
] as const
type TabId = typeof TABS[number]['id']

/** one of the icons in src/assets/icons, drawn in the text colour around it (white when active, grey when not) */
function TintIcon({ src, className = 'h-5 w-5' }: { src: string; className?: string }) {
  return <span aria-hidden className={cn('inline-block shrink-0 bg-current', className)}
    style={{ WebkitMaskImage: `url("${src}")`, maskImage: `url("${src}")`, WebkitMaskSize: 'contain', maskSize: 'contain',
      WebkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat', WebkitMaskPosition: 'center', maskPosition: 'center' }} />
}

const LS_FORGE = 'roller_forge_level'
const FORGE_LEVELS = [1, 2, 3, 4, 5]

function loadForge() {
  try { const n = parseInt(localStorage.getItem(LS_FORGE) ?? '', 10); return n >= 1 && n <= 5 ? n : 1 } catch { return 1 }
}

/** Merge page: parts merging and miner merging (recipes from the merges sheet). */
export default function Merge() {
  // each Merge window keeps its own tab
  const [tab, setTab] = useState<TabId>('parts')
  // Shared by parts and miner merging
  const [forgeLevel, setForgeLevel] = useState(loadForge)
  const changeForge = (lvl: number) => {
    setForgeLevel(lvl)
    try { localStorage.setItem(LS_FORGE, String(lvl)) } catch { /* storage unavailable */ }
  }

  return (
    <div className="space-y-6">
      <div className="max-w-7xl mx-auto px-1 sm:px-4 flex flex-wrap items-center gap-3">
        {/* two separate tab buttons (no glow) */}
        <div role="tablist" aria-label="What to merge" className="inline-flex gap-2">
          {TABS.map(t => {
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-4 py-2 text-sm font-medium transition-all',
                  active ? 'bg-purple-500/20 text-white border-purple-400/50' : 'bg-slate-900/70 text-slate-400 hover:text-white border-slate-800 hover:border-slate-600',
                )}
              >
                <TintIcon src={t.icon} />{t.label}
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
            <TintIcon src={forgeIcon} className="h-5 w-5" />Forge level
          </span>
          {/* a choice: the joined solid buttons used for choices across the site */}
          <div role="radiogroup" aria-label="Forge level" className="inline-flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
            {FORGE_LEVELS.map(lvl => (
              <button
                key={lvl}
                type="button"
                role="radio"
                aria-checked={forgeLevel === lvl}
                onClick={() => changeForge(lvl)}
                title={FORGE_DISCOUNTS[lvl] ? `${(FORGE_DISCOUNTS[lvl] * 100).toFixed(0)}% off parts and merge fees` : 'No discount'}
                className={cn(
                  'min-w-[48px] px-3 py-2.5 transition',
                  forgeLevel === lvl ? 'bg-purple-500 text-white' : 'text-slate-400 hover:text-white',
                )}
              >Lvl {lvl}</button>
            ))}
          </div>
        </div>
      </div>

      {/* both tabs share the forge level above */}
      {tab === 'parts' ? <PartsCalculator forgeLevel={forgeLevel} /> : <MinerMerge forgeLevel={forgeLevel} />}
    </div>
  )
}
