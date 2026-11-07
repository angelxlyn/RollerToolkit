// Shared helpers for Supabase reads so pages never spin forever.

export const QUERY_TIMEOUT_MS = 15_000

/** Abort signal that fires after QUERY_TIMEOUT_MS — pass to supabase `.abortSignal()` */
export function queryTimeout(): AbortSignal {
  return AbortSignal.timeout(QUERY_TIMEOUT_MS)
}

/** Turn any thrown/returned error into a short, user-friendly message */
export function friendlyError(err: unknown): string {
  const msg = (err as any)?.message ?? String(err ?? '')
  if (/abort|timeout/i.test(msg)) return 'The server took too long to respond.'
  if (/failed to fetch|network|load failed/i.test(msg)) return 'Could not reach the server. Check your connection.'
  return msg || 'Something went wrong.'
}
