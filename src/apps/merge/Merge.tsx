import { useLayoutEffect, useRef, useState } from 'react'
import partsIcon from '../../assets/icons/parts.svg'
import minersIcon from '../../assets/icons/miners.svg'
import forgeIcon from '../../assets/icons/forge.svg'
import { FORGE_DISCOUNTS } from '../../constants'
import { useParts } from '../../lib/partsLoader'
import { cn } from '../../lib/utils'
import PartsCalculator from './parts/PartsCalculator'
import MinerMerge from './miners/MinerMerge'
import { useAppTarget } from '../../lib/appTarget'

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

function loadForge() {
  try { const n = parseInt(localStorage.getItem(LS_FORGE) ?? '', 10); return n >= 1 && n <= 5 ? n : 1 } catch { return 1 }
}

/** Merge page: parts merging and miner merging (recipes from the merges sheet). */
export default function Merge() {
  // each Merge window keeps its own tab
  const [tab, setTab] = useState<TabId>('parts')
  // opened from the taskbar search on one miner: the Miners tab on that miner (n: a new request each time)
  const [openMiner, setOpenMiner] = useState<{ id: string; rarity?: string; n: number } | null>(null)
  useAppTarget('merge', t => { setTab('miners'); setOpenMiner(o => ({ id: t.minerId, rarity: t.rarity, n: (o?.n ?? 0) + 1 })) })
  // Shared by parts and miner merging
  const [forgeLevel, setForgeLevel] = useState(loadForge)
  // the forge levels (the forge_levels table: admin → Merges → Parts, or the merges sheet's parts / forge tabs)
  useParts()   // draws again when they load
  const forgeLevels = Object.keys(FORGE_DISCOUNTS).map(Number).sort((a, b) => a - b)
  const changeForge = (lvl: number) => {
    setForgeLevel(lvl)
    try { localStorage.setItem(LS_FORGE, String(lvl)) } catch { /* storage unavailable */ }
  }

  // the tabs and the forge level share one row when they fit; if not, the "Forge level" words go (the icon keeps them as its tooltip); if even that doesn't fit, the forge level goes to
  // its own line under the tabs, with its words back
  const rowRef = useRef<HTMLDivElement>(null)
  const sizes = useRef({ full: 0, compact: 0 })   // how wide the row is each way (measured with the full labels)
  const [mode, setMode] = useState<'full' | 'compact' | 'wrap'>('full')
  const compact = mode === 'compact'
  useLayoutEffect(() => {
    const row = rowRef.current
    if (!row) return
    const check = () => {
      if (mode !== 'compact') {
        const kids = [...row.children] as HTMLElement[]
        // each part's own contents (on its own line the forge level stretches across, so its width would say nothing)
        const inner = (k: HTMLElement) => {
          const parts = [...k.children] as HTMLElement[]
          return parts.reduce((w, c) => w + c.offsetWidth, 0) + (parseFloat(getComputedStyle(k).columnGap) || 0) * Math.max(0, parts.length - 1)
        }
        const full = kids.reduce((w, k) => w + inner(k), 0) + 12 * (kids.length - 1)
        const words = row.querySelector<HTMLElement>('[data-forge-words]')?.offsetWidth ?? 0
        sizes.current = { full, compact: full - words - 6 - 16 }   // 6: the gap before the words; 16: the tabs' smaller padding
      }
      const cs = getComputedStyle(row)
      const room = row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      setMode(sizes.current.full <= room ? 'full' : sizes.current.compact <= room ? 'compact' : 'wrap')
    }
    check()
    const ro = new ResizeObserver(check)
    ro.observe(row)
    return () => ro.disconnect()
  }, [mode])

  return (
    <div className="space-y-6">
      <div ref={rowRef} className="max-w-7xl mx-auto px-1 sm:px-4 flex flex-wrap items-center gap-3">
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
                  'flex items-center gap-2 rounded-lg border py-2 text-sm font-medium transition-all', compact ? 'px-3' : 'px-4',
                  active ? 'bg-purple-500/20 text-white border-purple-400/50' : 'bg-slate-900/70 text-slate-400 hover:text-white border-slate-800 hover:border-slate-600',
                )}
              >
                <TintIcon src={t.icon} />{t.label}
              </button>
            )
          })}
        </div>

        <div className={cn('flex items-center gap-2', mode === 'wrap' ? 'basis-full' : 'ml-auto')}>
          <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-slate-400" title="Forge level">
            <TintIcon src={forgeIcon} className="h-5 w-5" />{compact ? <span className="sr-only">Forge level</span> : <span data-forge-words>Forge level</span>}
          </span>
          {/* a choice: the joined solid buttons used for choices across the site */}
          <div role="radiogroup" aria-label="Forge level" className="inline-flex overflow-hidden rounded-xl border border-slate-700 text-xs font-semibold">
            {forgeLevels.map(lvl => (
              <button
                key={lvl}
                type="button"
                role="radio"
                aria-checked={forgeLevel === lvl}
                onClick={() => changeForge(lvl)}
                title={FORGE_DISCOUNTS[lvl] ? `${(FORGE_DISCOUNTS[lvl] * 100).toFixed(0)}% off parts and merge fees` : 'No discount'}
                className={cn(
                  'min-w-[38px] px-2 py-2.5 transition',
                  forgeLevel === lvl ? 'choice-on' : 'text-slate-400 hover:text-white',
                )}
                aria-label={`Forge level ${lvl}`}
              >{lvl}</button>
            ))}
          </div>
        </div>
      </div>

      {/* both tabs share the forge level above */}
      {tab === 'parts' ? <PartsCalculator forgeLevel={forgeLevel} /> : <MinerMerge forgeLevel={forgeLevel} openMiner={openMiner} />}
    </div>
  )
}
