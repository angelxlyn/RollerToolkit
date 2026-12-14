import { jsonChunks } from './rcRacks'
import { RARITIES } from '../constants'
import type { PartType, PartRarity } from '../types'

/**
 * Parts crafting recipes from RollerCoin's crafting list (login-only; paste the Response):
 *   { data: { craftings: [{ price: { currency, amount }, prev_item_info: { type, level },
 *     required_items: [{ item_id, count, level }], result: { _id, item_data: { level } } }] } }
 * level 0 = common … 4 = legendary. price.amount is RLT ×1e6, before the forge discount
 * (price_with_discount is the pasting player's own discount, so it isn't used).
 */

export type Converter = { requiredParts: number; mergeFee: number }
export type Converters = Record<PartType, Partial<Record<Exclude<PartRarity, 'common'>, Converter>>>

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const PARTS: PartType[] = ['fan', 'wire', 'hashboard']

export function parsePartsCrafting(text: string): { converters: Converters; count: number } {
  const converters: Converters = { fan: {}, wire: {}, hashboard: {} }
  let count = 0
  for (const c of jsonChunks(text)) {
    const d = isObj(c) && isObj(c.data) ? c.data : c
    const list = isObj(d) && Array.isArray(d.craftings) ? d.craftings : Array.isArray(d) ? d : []
    for (const x of list.filter(isObj)) {
      const part = String(x.prev_item_info?.type ?? x.result?.type ?? '').toLowerCase() as PartType
      const level = Number(x.result?.item_data?.level ?? x.result?.level)
      const rarity = RARITIES[level] as PartRarity | undefined
      const req = (Array.isArray(x.required_items) ? x.required_items : []).find((r: Obj) => /mutation/i.test(String(r.type ?? '')))
      const amount = Number(x.price?.amount)
      if (!PARTS.includes(part) || !rarity || rarity === 'common' || !req || !Number.isFinite(amount)) continue
      converters[part][rarity] = { requiredParts: Number(req.count) || 0, mergeFee: amount / 1e6 }
      count++
    }
  }
  if (!count) throw new Error('No crafting recipes found. Paste the Response of RollerCoin\'s parts crafting list (it has "craftings").')
  return { converters, count }
}
