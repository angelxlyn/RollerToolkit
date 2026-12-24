import type { VercelRequest, VercelResponse } from './_vercel.js'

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

/** What the picture really is, from its first bytes. RollerCoin serves some miner GIFs as
 *  "application/octet-stream", so the header alone can't be trusted. */
function sniffImageType(b: Buffer, path: string): string | null {
  if (b.length >= 6 && b.toString('ascii', 0, 4) === 'GIF8') return 'image/gif'
  if (b.length >= 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return 'image/png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (b.length >= 12 && b.toString('ascii', 4, 8) === 'ftyp' && /^avi[fs]/.test(b.toString('ascii', 8, 12))) return 'image/avif'
  if (/\.svg$/i.test(path) && /<svg[\s>]/i.test(b.toString('utf8', 0, Math.min(b.length, 1024)))) return 'image/svg+xml'
  return null
}

/** where a short address points: /img/<p> and /rc/<src>/<p> (see vercel.json) */
const SHORT_BASE: Record<string, string> = {
  img: 'https://static.rollercoin.com/static/img/',
  static: 'https://static.rollercoin.com/',
  app: 'https://rollercoin.com/',
  assets: 'https://productionassets.rollercoin.com/',
}

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

/** the RollerCoin address asked for: ?url=… (old links), or ?src=…&p=… from a short address (any other query, like
 *  RollerCoin's ?v=… version, goes along) */
function requestedUrl(query: VercelRequest['query']): string | undefined {
  const url = first(query.url)
  if (url) return url
  const base = SHORT_BASE[first(query.src) ?? '']
  const p = Array.isArray(query.p) ? query.p.join('/') : query.p
  if (!base || !p) return undefined
  const rest = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) {
    if (k === 'src' || k === 'p' || k === 'url') continue
    for (const one of Array.isArray(v) ? v : [v]) if (one != null) rest.append(k, one)
  }
  const qs = rest.toString()
  return base + p.split('/').map(seg => encodeURIComponent(decodeURIComponent(seg))).join('/') + (qs ? `?${qs}` : '')
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const target = parseAllowedUrl(requestedUrl(req.query))
  if (!target) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(400).json({ error: 'Invalid or disallowed image URL' })
  }

  try {
    // redirects are followed by hand, and only while they stay on RollerCoin's allowed addresses
    let url = target
    let upstream: Response | null = null
    for (let hop = 0; hop < 4; hop++) {
      upstream = await fetch(url.toString(), {
        method: req.method,
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; RollerToolkit/2.0)',
          Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(10_000),
      })
      if (upstream.status < 300 || upstream.status >= 400) break
      const next = upstream.headers.get('location')
      const allowed = next ? parseAllowedUrl(new URL(next, url).toString()) : null
      if (!allowed || hop === 3) {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(502).json({ error: 'Upstream image fetch failed' })
      }
      url = allowed
    }
    if (!upstream) throw new Error('no response')

    if (!upstream.ok) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(upstream.status).json({ error: 'Upstream image fetch failed' })
    }
    const headerType = (upstream.headers.get('content-type') ?? '').toLowerCase()

    if (req.method === 'HEAD') {
      // can't look at the bytes; trust an image header, or the file extension for an unlabeled file
      if (!headerType.startsWith('image/') && !ASSET_EXT_RE.test(url.pathname)) {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(502).json({ error: 'Upstream image fetch failed' })
      }
      res.setHeader('Content-Type', headerType.startsWith('image/') ? headerType : 'application/octet-stream')
      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800')
      return res.status(200).send('')
    }

    // only pass on real pictures, labelled by what they actually are (never upstream HTML/JSON)
    const body = Buffer.from(await upstream.arrayBuffer())
    const contentType = sniffImageType(body, url.pathname)
    if (!contentType) {
      res.setHeader('Cache-Control', 'no-store')
      return res.status(502).json({ error: 'Upstream image fetch failed' })
    }

    res.setHeader('Content-Type', contentType)
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000, stale-while-revalidate=604800')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox")
    return res.status(200).send(body)
  } catch {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(502).json({ error: 'Could not reach RollerCoin image server' })
  }
}
