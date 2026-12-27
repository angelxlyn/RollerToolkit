// Client side of the public-profile lookup (/api/rollercoin/user).

export interface RcPowerData {
  games: number          // Gh/s
  miners: number         // Gh/s
  bonus: number          // Gh/s
  bonus_percent: number  // x100 (72000 = 720%)
  current_power: number  // Gh/s
  racks: number          // Gh/s
  temp: number           // Gh/s
  [k: string]: number
}

export interface RcUserLookup {
  profileName: string
  userId: string
  fetchedAt: string
  cached?: boolean
  profile: {
    name: string
    leagueId: string | null
    leagueTitle: string | null
    leagueImage: string | null
    registration: string | null
  }
  power: RcPowerData
  room: { success: boolean; data: unknown }
}

/** the last username fetched, kept per tool: a name typed in Earnings stays in Earnings (the Room Simulator and the
 *  burn estimator remember their own). Earnings starts from the name every tool used to share */
const LS_LAST = 'rollertoolkit_rc_username'
export type UsernameScope = 'earnings' | 'room' | 'burn'
export const loadLastUsername = (scope: UsernameScope) => {
  try { return localStorage.getItem(`${LS_LAST}:${scope}`) ?? (scope === 'earnings' ? localStorage.getItem(LS_LAST) ?? '' : '') } catch { return '' }
}
export const saveLastUsername = (scope: UsernameScope, v: string) => { try { localStorage.setItem(`${LS_LAST}:${scope}`, v) } catch { /* storage unavailable */ } }

export async function fetchRcUser(username: string): Promise<RcUserLookup> {
  const res = await fetch(`/api/rollercoin/user?username=${encodeURIComponent(username.trim())}`)
  const text = await res.text()
  let json: any = null
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  if (!json) {
    // An HTML page (e.g. Vite's dev server answering /api with index.html) or a missing function
    throw new Error(
      import.meta.env.DEV
        ? 'Fetch by name needs the server functions: run the site with "npm run dev" (or "vercel dev"), or use the deployed site.'
        : 'The lookup service is not available right now.',
    )
  }
  if (!res.ok) throw new Error(json.error ?? `Lookup failed (${res.status})`)
  return json as RcUserLookup
}
