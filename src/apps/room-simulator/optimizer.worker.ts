// Runs the room optimizer off the main thread so big inventories never freeze the page.
import { optimizeLayout, type OwnedMiner, type RoomRack, type OptimizeGoal } from './optimizer'

// capGh is a league limit, compared against league power (boosts don't count)
export interface OptimizerJob { id: number; racks: RoomRack[]; miners: OwnedMiner[]; capGh: number; goal?: OptimizeGoal }

self.onmessage = (e: MessageEvent<OptimizerJob>) => {
  const { id, racks, miners, capGh, goal } = e.data
  try {
    const result = optimizeLayout(racks, miners, capGh, goal)
    self.postMessage({ id, result })
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
