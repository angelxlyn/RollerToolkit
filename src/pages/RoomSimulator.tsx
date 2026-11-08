import { RoomOptimizer } from '../components/simulator/RoomOptimizer'
import { useMiners }     from '../hooks/useMiners'
import { useRacks }      from '../hooks/useRacks'

/**
 * One simulator: load your room + inventory, optimize it, then keep editing by hand.
 * The miner database is optional: pasted data always wins, the database only fills gaps.
 */
export default function RoomSimulator() {
  const { miners } = useMiners()
  const { racks }  = useRacks()
  return <RoomOptimizer dbMiners={miners} dbRacks={racks} />
}
