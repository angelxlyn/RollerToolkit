import { parseProgression, type EventLevel } from './rcEvents'

/** the burning event's progress levels: points to reach each level, and its reward */
export interface BurningProgress {
  /** RollerCoin's id for the levels (not the burning event's own id) */
  id: string | null
  end: string | null
  /** points per level and in total, already divided (15,000 rather than 15,000,000,000) */
  levels: EventLevel[]
}

export interface BurningGroupLimit {
  itemType: string
  pointsLimitCount: number
  userItemPoints: number
}

export interface BurningData {
  id: string | null
  name: string | null
  description: string | null
  start: string | null
  end: string | null
  slots: number | null
  processingTimeMs: number | null
  instantSale: boolean
  speedup: { amount: number; currency: string } | null
  rewardCurrency: string | null
  groupLimits: BurningGroupLimit[]
  files: {
    rewardIcon: string | null
    header: string | null
    background: string | null
    startBurn: string | null
    burnInProgress: string | null
    completeBurn: string | null
    claimReward: string | null
    faqBanner: string | null
    faqBannerMobile: string | null
  }
  animationSettings: unknown
  /** the progress levels (from its own paste) */
  progress?: BurningProgress | null
}

const isObj = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const n = (v: unknown): number | null => v !== null && v !== '' && v !== undefined && Number.isFinite(Number(v)) ? Number(v) : null
const text = (v: unknown): string => typeof v === 'string' ? v : isObj(v) ? String(v.en ?? Object.values(v).find(x => typeof x === 'string') ?? '') : ''

/** Extract the JSON object RollerCoin sends in the burning event config response. */
export function parseBurning(textIn: string): BurningData {
  const start = textIn.indexOf('{')
  const end = textIn.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('No JSON found. Paste the config?event_type=burning Response body.')

  let root: unknown
  try { root = JSON.parse(textIn.slice(start, end + 1)) } catch { throw new Error('Could not read this burning event config JSON.') }
  const envelope = isObj(root) ? root : null
  if (!envelope) throw new Error('The burning config response is not an object.')
  const d = isObj(envelope.data) ? envelope.data : envelope
  if (String(d.type ?? '') !== 'burning') throw new Error('This is not a burning event config response.')

  const files = isObj(d.files) ? d.files : {}
  const speed = isObj(d.speedup_per_hour) ? d.speedup_per_hour : null
  const result: BurningData = {
    id: typeof d.system_sale_event_id === 'string' ? d.system_sale_event_id : null,
    name: text(d.title) || null,
    description: text(d.description) || null,
    start: typeof d.start_date === 'string' ? d.start_date : null,
    end: typeof d.end_date === 'string' ? d.end_date : null,
    slots: n(d.slots),
    processingTimeMs: n(d.default_processing_time_ms),
    instantSale: d.is_instant_sale === true,
    speedup: speed ? { amount: n(speed.amount) ?? 0, currency: String(speed.currency ?? '') } : null,
    rewardCurrency: typeof d.reward_currency === 'string' ? d.reward_currency : null,
    groupLimits: Array.isArray(d.group_limits) ? d.group_limits.filter(isObj).map(x => ({
      itemType: String(x.item_type ?? ''),
      pointsLimitCount: n(x.points_limit_count) ?? 0,
      userItemPoints: n(x.user_item_points) ?? 0,
    })) : [],
    files: {
      rewardIcon: typeof files.reward_icon === 'string' ? files.reward_icon : null,
      header: typeof files.header_img === 'string' ? files.header_img : null,
      background: typeof files.background_img === 'string' ? files.background_img : null,
      startBurn: typeof files.start_burn === 'string' ? files.start_burn : null,
      burnInProgress: typeof files.burn_in_progress === 'string' ? files.burn_in_progress : null,
      completeBurn: typeof files.complete_burn === 'string' ? files.complete_burn : null,
      claimReward: typeof files.claim_reward === 'string' ? files.claim_reward : null,
      faqBanner: typeof files.faq_banner === 'string' ? files.faq_banner : null,
      faqBannerMobile: typeof files.faq_banner_mobile === 'string' ? files.faq_banner_mobile : null,
    },
    animationSettings: d.animation_settings ?? null,
  }
  if (!result.end) throw new Error('The burning config response has no end_date.')
  return result
}

/**
 * The burning event's levels: RollerCoin sends them as a progression event (progression_event_type
 * "system_sales_event"), base64 inside `data`, with points ×1,000,000 (its divider).
 */
export function parseBurningProgress(textIn: string): BurningProgress {
  const p = parseProgression(textIn)
  if (!p.levels.length) throw new Error('No levels found. Paste the burning event\'s progression-event Response (it has levels_config).')
  const div = p.divider && p.divider > 0 ? p.divider : 1
  return {
    id: p.id, end: p.end,
    levels: p.levels.map(l => ({ ...l, xp: l.xp / div, levelXp: l.levelXp / div })),
  }
}
