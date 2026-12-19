import { useMemo }       from 'react'
import { RoomOptimizer } from './RoomOptimizer'
import { useMiners }     from '../../hooks/useMiners'
import { useRacks }      from '../../hooks/useRacks'
import { useSets }       from '../../hooks/useSets'
import type { SetCatalog } from './optimizer'

const RARITY_LEVEL: Record<string, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4, unreal: 5, legacy: 6 }
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * One simulator: load your room + inventory, optimize it, then keep editing by hand.
 * The miner database is optional: pasted data always wins, the database only fills gaps.
 */
export default function RoomSimulator() {
  const { miners } = useMiners()
  const { racks }  = useRacks()
  const { sets }   = useSets()
  // racks by name: bonus (%), cells, picture id and set, for racks whose paste lacks them and for adding racks
  const dbRacks = useMemo(() => racks.map(r => ({ id: r.id, name: r.name, bonus: r.bonus / 100, slots: r.cells, set: r.set?.name ?? null, sellable: r.sellable ?? null, released: r.released_at ?? null })), [racks])
  // which miners belong to which set, and each set's levels: the room counts the set bonuses from this
  const setCatalog = useMemo((): SetCatalog | null => {
    if (!sets.length) return null
    const byId: SetCatalog['sets'] = {}
    for (const st of sets) byId[st.id] = { id: st.id, name: st.name, levels: (st.levels ?? []).filter(l => !l.condition_type || l.condition_type === 'unique_miner') }
    const m: SetCatalog['miners'] = {}
    for (const d of miners) {
      if (!d.set_id || !byId[d.set_id]) continue
      const levels = d.set_rarities?.length ? d.set_rarities.map(r => RARITY_LEVEL[r.toLowerCase()]).filter(n => n != null) : null
      m[norm(d.name)] = { setId: d.set_id, levels }
    }
    const rk: SetCatalog['racks'] = {}
    for (const r of racks) {
      const id = r.set_id ?? r.set?.id
      if (!id || !byId[id]) continue
      rk[r.id] = id
      rk[norm(r.name)] = id
    }
    return { sets: byId, miners: m, racks: rk }
  }, [sets, miners, racks])
  return <RoomOptimizer dbMiners={miners} dbRacks={dbRacks} setCatalog={setCatalog} />
}
