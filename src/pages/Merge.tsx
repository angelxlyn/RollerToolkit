import { useSearchParams } from 'react-router-dom'
import { Cpu, Puzzle, Hourglass } from 'lucide-react'
import { cn } from '../lib/utils'
import PartsCalculator from './PartsCalculator'

const TABS = [
  { id: 'parts',  label: 'Parts',  icon: Puzzle },
  { id: 'miners', label: 'Miners', icon: Cpu },
] as const
type TabId = typeof TABS[number]['id']

/** Merge page: parts merging today, miner merging once the recipe data is in. */
export default function Merge() {
  const [params, setParams] = useSearchParams()
  const tab: TabId = params.get('tab') === 'miners' ? 'miners' : 'parts'

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="What to merge" className="max-w-7xl mx-auto px-1 sm:px-4">
        <div className="inline-flex gap-1 p-1 rounded-xl bg-slate-900/70 border border-slate-800">
          {TABS.map(t => {
            const Icon = t.icon
            const active = tab === t.id
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setParams(t.id === 'parts' ? {} : { tab: t.id }, { replace: true })}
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
      </div>

      {tab === 'parts' ? <PartsCalculator /> : (
        <div className="max-w-7xl mx-auto px-1 sm:px-4">
          <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-16 text-center">
            <Hourglass className="h-8 w-8 text-purple-400 mx-auto mb-3" />
            <h2 className="font-display text-xl font-semibold text-white">Miner merging is coming soon</h2>
            <p className="text-sm text-slate-400 mt-2 max-w-md mx-auto">
              Plan a miner's merge from one rarity to the next: the parts and RLT each step needs, and the power and BP you gain.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}
