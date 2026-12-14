import type { CurrencyKey } from '../types'

export interface BlockRewardChange {
  league: string
  currency: CurrencyKey
  previous: number
  next: number
}

export interface BlockRewardUpdate {
  id: string
  syncedAt: string
  source: 'daily' | 'live'   // the daily sync, or an admin's live stats upload
  changes: BlockRewardChange[]
  sheetPushErrors: string[]
  failedLeagues: { league: string; error: string }[]
}

const CURRENCY_KEYS: CurrencyKey[] = [
  'btc', 'ltc', 'bnb', 'pol', 'xrp', 'doge', 'eth', 'trx', 'sol', 'algo', 'usdt', 'rlt', 'rst', 'hmt',
]

function isBlockRewardChange(value: unknown): value is BlockRewardChange {
  if (typeof value !== 'object' || value === null) return false
  const change = value as Record<string, unknown>
  return typeof change.league === 'string'
    && typeof change.currency === 'string'
    && CURRENCY_KEYS.includes(change.currency as CurrencyKey)
    && typeof change.previous === 'number'
    && Number.isFinite(change.previous)
    && typeof change.next === 'number'
    && Number.isFinite(change.next)
}

export async function fetchLatestBlockRewardUpdate(signal?: AbortSignal): Promise<BlockRewardUpdate | null> {
  const response = await fetch('/api/rollercoin/block-reward-updates', { signal })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error
      : `Block reward report lookup failed (${response.status}).`
    throw new Error(error)
  }

  if (typeof body !== 'object' || body === null || !('update' in body) || body.update == null) return null
  const update = body.update
  if (typeof update !== 'object' || !('id' in update) || typeof update.id !== 'string'
    || !('syncedAt' in update) || typeof update.syncedAt !== 'string'
    || !('changes' in update) || !Array.isArray(update.changes)) {
    throw new Error('The block reward report returned an invalid response.')
  }
  const sheetPushErrors = 'sheetPushErrors' in update && Array.isArray(update.sheetPushErrors)
    ? update.sheetPushErrors.filter((error): error is string => typeof error === 'string')
    : []
  const failedLeagues = 'failedLeagues' in update && Array.isArray(update.failedLeagues)
    ? update.failedLeagues.flatMap(item => {
      if (typeof item !== 'object' || item === null || !('league' in item) || !('error' in item)
        || typeof item.league !== 'string' || typeof item.error !== 'string') return []
      return [{ league: item.league, error: item.error }]
    })
    : []

  return {
    id: update.id,
    syncedAt: update.syncedAt,
    source: 'source' in update && update.source === 'live' ? 'live' : 'daily',
    changes: update.changes.filter(isBlockRewardChange),
    sheetPushErrors,
    failedLeagues,
  }
}
