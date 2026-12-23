import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import sellableIcon from '../assets/icons/sellable.svg'
import unsellableIcon from '../assets/icons/unsellable.svg'

/** RollerCoin's sellable / not sellable mark */
export function SellIcon({ sellable, size = 15 }: { sellable: boolean; size?: number }) {
  const label = sellable ? 'Sellable' : 'Not sellable'
  return <img src={sellable ? sellableIcon : unsellableIcon} alt={label} title={label} width={size} height={size} className="shrink-0" />
}

/**
 * Whether items can be sold, from the database, for rewards whose paste didn't say:
 * miners by name, racks by id (racks whose sellable isn't known yet are left out).
 */
export function useSellable(table: 'miners' | 'racks', field: 'name' | 'id', values: string[]) {
  const [map, setMap] = useState<Map<string, boolean>>(new Map())
  const key = [...new Set(values)].sort().join('\u0000')
  useEffect(() => {
    const list = key ? key.split('\u0000') : []
    if (!list.length) return
    let alive = true
    supabase.from(table).select(`${field},sellable`).in(field, list).is('deleted_at', null)
      .then(({ data }) => {
        if (!alive || !data) return
        setMap(new Map((data as Record<string, unknown>[]).filter(x => typeof x.sellable === 'boolean').map(x => [String(x[field]), x.sellable as boolean])))
      }, () => {})
    return () => { alive = false }
  }, [table, field, key])
  return map
}
