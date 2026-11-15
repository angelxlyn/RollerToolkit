import { useMemo }       from 'react'
import { RoomOptimizer } from './RoomOptimizer'
import { useMiners }     from '../../hooks/useMiners'
import { useRacks }      from '../../hooks/useRacks'

/**
 * One simulator: load your room + inventory, optimize it, then keep editing by hand.
 * The miner database is optional: pasted data always wins, the database only fills gaps.
 */
export default function RoomSimulator() {
  const { miners } = useMiners()
  const { racks }  = useRacks()
  // the optimizer only needs a rack's bonus (%) and size by name, for racks whose room data lacks them
  const dbRacks = useMemo(() => racks.map(r => ({ name: r.name, bonus: r.power_percent / 100, slots: r.cells })), [racks])
  return <RoomOptimizer dbMiners={miners} dbRacks={dbRacks} />
}
