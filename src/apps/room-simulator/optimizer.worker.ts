// Runs the room optimizer off the main thread so big inventories never freeze the page.
import { optimizeLayout, setSetCatalog, type OwnedMiner, type RoomRack, type OptimizeGoal, type SetCatalog } from './optimizer'

// capGh is a league limit, compared against league power (boosts don't count)
export interface OptimizerJob { id: number; racks: RoomRack[]; miners: OwnedMiner[]; capGh: number; goal?: OptimizeGoal; sets?: SetCatalog | null; withSets?: boolean; startRows?: string[][][] }

self.onmessage = (e: MessageEvent<OptimizerJob>) => {
  const { id, racks, miners, capGh, goal, sets, withSets, startRows } = e.data
  setSetCatalog(sets ?? null)   // the worker has its own copy of the module
  try {
    const result = optimizeLayout(racks, miners, capGh, goal, !!withSets, startRows)
    self.postMessage({ id, result })
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
