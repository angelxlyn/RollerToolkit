import { Hourglass } from 'lucide-react'

/** Miners tab of Merge: plan a miner's merge from one rarity to the next. (Coming soon.) */
// gets the shared forge level now so the merge planner can use it once it's built
export default function MinerMerge(_props: { forgeLevel: number }) {
  return (
    <div className="max-w-7xl mx-auto px-1 sm:px-4">
      <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-6 py-16 text-center">
        <Hourglass className="h-8 w-8 text-purple-400 mx-auto mb-3" />
        <h2 className="font-display text-xl font-semibold text-white">Miner merging is coming soon</h2>
        <p className="text-sm text-slate-400 mt-2 max-w-md mx-auto">
          Plan a miner's merge from one rarity to the next: the parts and RLT each step needs, and the power and BP you gain.
        </p>
      </div>
    </div>
  )
}
