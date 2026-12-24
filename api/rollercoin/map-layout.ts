import type { VercelRequest, VercelResponse } from '../_vercel.js'

/**
 * GET /api/rollercoin/map-layout?id=<expedition id>
 *
 * How an expedition's road is laid out, from RollerCoin's public map files (Tiled maps in
 * static.rollercoin.com/static/img/expeditions/<id>/: layer2.json behind, layer4.json in front; no login).
 * Their server doesn't let other sites read these from the browser, so this passes them on.
 * Returns { width, height, tile, columns, image, layers: [cells…] }: width × height cells of `tile` px,
 * each cell a tile number in `image` (1 = its first tile, 0 = empty).
 */

const STATIC = 'https://static.rollercoin.com/static/img/expeditions'
const CACHE_MS = 24 * 60 * 60 * 1000
const cache = new Map<string, { at: number; body: unknown }>()

async function getJson(url: string): Promise<any | null> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 10_000)
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { accept: 'application/json' } })
    return res.ok ? await res.json() : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
  const id = String(req.query.id ?? '')
  if (!/^[0-9a-f]{24}$/i.test(id)) return res.status(400).json({ error: 'Unknown expedition.' })

  const hit = cache.get(id)
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.setHeader('Cache-Control', 'public, max-age=86400')
    return res.status(200).json(hit.body)
  }

  const [back, front] = await Promise.all([getJson(`${STATIC}/${id}/layer2.json`), getJson(`${STATIC}/${id}/layer4.json`)])
  const maps = [back, front].filter(m => Array.isArray(m?.layers?.[0]?.data))
  if (!maps.length) return res.status(404).json({ error: 'No road layout for this expedition.' })

  const first = maps[0]
  // the tile sheet: named inside the map when it's embedded, otherwise the map folder's road.png
  const sheet = first.tilesets?.find((t: any) => t?.image) ?? null
  const tile = Number(first.tilewidth) || 32
  const body = {
    width: Number(first.width) || 0,
    height: Number(first.height) || 0,
    tile,
    columns: Number(sheet?.columns) || 40,
    image: typeof sheet?.image === 'string' ? sheet.image : 'road.png',
    // Tiled keeps flip flags in the top bits; these maps don't use them
    layers: maps.map(m => (m.layers[0].data as number[]).map(g => (Number(g) || 0) & 0x1fffffff)),
  }
  cache.set(id, { at: Date.now(), body })
  res.setHeader('Cache-Control', 'public, max-age=86400')
  return res.status(200).json(body)
}
