import { useState } from 'react'
import { Cpu, Wrench } from 'lucide-react'
import { RecipesTab } from './RecipesTab'
import { PartsCraftingCard } from './PartsCraftingCard'

/** Admin → Merges: miner recipes (from the merges sheet) and RollerCoin's parts crafting recipes, one tab each */
const LS_SUB = 'rollertoolkit_admin_merges_tab'
type Sub = 'miners' | 'parts'

export function MergesAdmin() {
  const [sub, setSub] = useState<Sub>(() => { try { return localStorage.getItem(LS_SUB) === 'parts' ? 'parts' : 'miners' } catch { return 'miners' } })
  const pick = (s: Sub) => { setSub(s); try { localStorage.setItem(LS_SUB, s) } catch { /* ignore */ } }
  const tab = (s: Sub, label: string, Icon: typeof Cpu) => (
    <button type="button" onClick={() => pick(s)} aria-pressed={sub === s}
      className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border transition ${sub === s ? 'bg-purple-500/20 border-purple-400/60 text-white' : 'border-slate-700 text-slate-400 hover:text-white'}`}>
      <Icon className="h-4 w-4" />{label}
    </button>
  )
  return (
    <div>
      <div className="mb-4 flex gap-2">
        {tab('miners', 'Miners', Cpu)}
        {tab('parts', 'Parts', Wrench)}
      </div>
      {sub === 'miners' ? <RecipesTab /> : <PartsCraftingCard />}
    </div>
  )
}
