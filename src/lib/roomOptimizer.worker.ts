// Runs the room optimizer off the main thread so big inventories never freeze the page.
import { optimizeLayout, type OwnedMiner, type RoomRack } from './roomOptimizer'

export interface OptimizerJob { id: number; racks: RoomRack[]; miners: OwnedMiner[]; capGh: number }

self.onmessage = (e: MessageEvent<OptimizerJob>) => {
  const { id, racks, miners, capGh } = e.data
  try {
    const result = optimizeLayout(racks, miners, capGh)
    self.postMessage({ id, result })
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
