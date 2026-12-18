import type { VercelRequest, VercelResponse } from '@vercel/node'

const ALLOWED_HOSTS = new Set([
  'static.rollercoin.com',
  'rollercoin.com',
  'productionassets.rollercoin.com',
])

const ASSET_EXT_RE = /\.(png|gif|webp|jpe?g|svg|avif)$/i

function parseAllowedUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string' || !raw.trim()) return null
  let parsed: URL
  try {
    parsed = new URL(raw.trim())
  } catch {
    return null
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return null
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) return null
  const p = parsed.pathname
  if (!p.startsWith('/static/') && !p.startsWith('/main-app/') && !ASSET_EXT_RE.test(p)) return null
  return parsed
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const raw = Array.isArray(req.query.url) ? req.query.url[0] : req.query.url
  const target = parseAllowedUrl(raw)
  if (!target) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(400).json({ error: 'Invalid or disallowed image URL' })
  }

  try {
    const upstream = await fetch(target.toString(), {
      method: req.method,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; RollerToolkit/2.0)',
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10_000),
    })

    const contentType = upstream.headers.get('content-type') ?? ''
    if (!upstream.ok || !contentType.toLowerCase().startsWith('image/')) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(upstream.ok ? 502 : upstream.status).json({ error: 'Upstream image fetch failed' })
    }

    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800')
    res.setHeader('X-Content-Type-Options', 'nosniff')

    if (req.method === 'HEAD') {
      return res.status(200).send('')
    }

    const body = Buffer.from(await upstream.arrayBuffer())
    return res.status(200).send(body)
  } catch {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(502).json({ error: 'Could not reach RollerCoin image server' })
  }
}
