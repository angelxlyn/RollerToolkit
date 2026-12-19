/**
 * Newest-first order for admin lists. RollerCoin's ids are MongoDB ObjectIds, whose first 8 hex characters are
 * the time they were created, so they give the order even when no release date was saved.
 */
export function objectIdTime(id: string): number | null {
  return /^[0-9a-f]{24}$/i.test(id) ? parseInt(id.slice(0, 8), 16) * 1000 : null
}

/** a release date (YYYY-MM-DD) if there is one, else the id's time */
export function addedTime(id: string, releasedAt?: string | null): number {
  const t = releasedAt ? Date.parse(releasedAt) : NaN
  return Number.isFinite(t) ? t : objectIdTime(id) ?? 0
}

export const newestFirst = <T extends { id: string; name: string }>(rows: T[], released?: (r: T) => string | null | undefined) =>
  [...rows].sort((a, b) => addedTime(b.id, released?.(b)) - addedTime(a.id, released?.(a)) || a.name.localeCompare(b.name))

/** the date the id was created, YYYY-MM-DD (for "Added" columns) */
export const idDate = (id: string) => {
  const t = objectIdTime(id)
  return t ? new Date(t).toISOString().slice(0, 10) : null
}
