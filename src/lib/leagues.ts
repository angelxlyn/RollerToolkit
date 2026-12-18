import { rcImg } from './rcImage'

export interface LeagueCatalogEntry {
  id: string
  name: string
  min_power_gh: number
  sort_order: number
}

export function leagueImageUrl(id: string | null | undefined): string | null {
  return id ? rcImg(`https://static.rollercoin.com/static/img/icons/leagues/${id}.png`) : null
}

export function maxLeaguePowerGh(name: string, leagues: readonly LeagueCatalogEntry[]): number {
  const index = leagues.findIndex(league => league.name.toUpperCase() === name.toUpperCase())
  if (index < 0 || index === leagues.length - 1) return Infinity
  return leagues[index + 1].min_power_gh - 1
}

export function leagueForPower(powerGh: number, leagues: readonly LeagueCatalogEntry[]): LeagueCatalogEntry | null {
  let match: LeagueCatalogEntry | null = null
  for (const league of leagues) {
    if (powerGh < league.min_power_gh) break
    match = league
  }
  return match
}
