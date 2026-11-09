// Runs the room optimizer off the main thread so big inventories never freeze the page.
import { optimizeLayout, type OwnedMiner, type RoomRack, type ExtraPower, type OptimizeGoal } from './roomOptimizer'

export interface OptimizerJob { id: number; racks: RoomRack[]; miners: OwnedMiner[]; capGh: number; extra?: ExtraPower; goal?: OptimizeGoal }

self.onmessage = (e: MessageEvent<OptimizerJob>) => {
  const { id, racks, miners, capGh, extra, goal } = e.data
  try {
    const result = optimizeLayout(racks, miners, capGh, extra, goal)
    self.postMessage({ id, result })
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
