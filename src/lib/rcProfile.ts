// Client side of the public-profile lookup (/api/rc/user).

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

const LS_LAST = 'roller_toolkit_rc_username'
export const loadLastUsername = () => { try { return localStorage.getItem(LS_LAST) ?? '' } catch { return '' } }
export const saveLastUsername = (v: string) => { try { localStorage.setItem(LS_LAST, v) } catch { /* storage unavailable */ } }

export async function fetchRcUser(username: string): Promise<RcUserLookup> {
  const res = await fetch(`/api/rc/user?username=${encodeURIComponent(username.trim())}`)
  const text = await res.text()
  let json: any = null
  try { json = JSON.parse(text) } catch { /* not JSON */ }
  if (!json) {
    // An HTML page (e.g. Vite's dev server answering /api with index.html) or a missing function
    throw new Error(
      import.meta.env.DEV
        ? 'Fetch by name needs the server functions: run the site with "vercel dev" (plain "npm run dev" can\'t run them), or use the deployed site.'
        : 'The lookup service is not available right now.',
    )
  }
  if (!res.ok) throw new Error(json.error ?? `Lookup failed (${res.status})`)
  return json as RcUserLookup
}
