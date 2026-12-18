// RollerCoin sets list (/api/storage/sets/list, needs a login, so it's pasted) -> rows for `sets`.
//
// Each set has levels; a level is reached by owning `condition_amount` different miners of
// the set (condition_type "unique_miner") and gives either flat power or a bonus %:
//   bonus_power   Gh/s added            (1500000 = 1.5 Eh/s)
//   percent_power bonus % x100          (500 = 5%)
// Levels stack: reaching level 2 gives level 1's reward plus level 2's.

export interface SetLevel {
  level: number
  condition_type: string
  condition_amount: number
  bonus_power: number
  percent_power: number
}

export interface SetRow {
  id: string
  name: string
  levels: SetLevel[]
  rc_updated_at: string | null
}

import { jsonChunks } from './rcRacks'
import { rcImg } from './rcImage'

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/** Accepts the full response ({success, data: {sets}}), just {sets}, or a plain list; several pasted one after another are combined. */
export function parseSets(text: string): { rows: SetRow[]; skipped: number } {
  const chunks = jsonChunks(text)
  if (chunks.length === 0) throw new Error('This is not valid JSON. Paste the whole sets/list response.')
  const list: any[] = chunks.flatMap((json: any) => json?.data?.sets ?? json?.sets ?? (Array.isArray(json) ? json : []))
  if (list.length === 0) throw new Error('No "sets" list found. Paste the whole sets/list response.')
  let skipped = 0
  const byId = new Map<string, SetRow>()
  for (const s of list) {
    const id = String(s?.set_id ?? s?._id ?? '').trim()
    const name = String(s?.title?.en ?? s?.title ?? '').trim()
    if (!id || !name) { skipped++; continue }
    const levels: SetLevel[] = (Array.isArray(s.levels) ? s.levels : [])
      .map((l: any) => ({
        level: num(l.level),
        condition_type: String(l.condition_type ?? 'unique_miner'),
        condition_amount: num(l.condition_amount),
        bonus_power: num(l.bonus_power),
        percent_power: num(l.percent_power),
      }))
      .sort((a: SetLevel, b: SetLevel) => a.level - b.level)
    byId.set(id, { id, name, levels, rc_updated_at: s.last_updated ?? null })
  }
  return { rows: [...byId.values()], skipped }
}

/**
 * A set's reward for a number of unique set miners on that set's racks.
 * Levels stack: every level reached adds its reward
 * (Roadside Stars with 3 unique miners = 20% + 50% = 70%).
 */
export function setRewardFor(levels: Pick<SetLevel, 'condition_amount' | 'bonus_power' | 'percent_power'>[], uniqueMiners: number) {
  let bonusPower = 0, percentPower = 0
  for (const l of levels) {
    if (uniqueMiners >= l.condition_amount) { bonusPower += l.bonus_power; percentPower += l.percent_power }
  }
  return { bonusPower, percent: percentPower / 100 } // Gh/s, %
}

/** "+5% bonus" / "+1.5 Eh/s" for one level. */
export function levelRewardText(l: Pick<SetLevel, 'bonus_power' | 'percent_power'>, formatPower: (gh: number) => string): string {
  const parts: string[] = []
  if (l.percent_power) parts.push(`+${(l.percent_power / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}% bonus`)
  if (l.bonus_power) parts.push(`+${formatPower(l.bonus_power)}`)
  return parts.join(' · ') || '—'
}

/** RollerCoin's preview picture of a set, built from its id. */
export const setPreviewUrl = (setId: string) => rcImg(`https://static.rollercoin.com/static/img/storage/sets/${setId}/preview.gif`)
