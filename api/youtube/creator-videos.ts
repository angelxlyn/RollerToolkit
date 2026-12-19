import type { VercelRequest, VercelResponse } from '@vercel/node'

/**
 * The latest uploads of the content creators shown on the About page, read from YouTube's public
 * channel feed (no API key). Shorts are left out: only what the channel's "Videos" tab lists.
 * Cached for an hour at Vercel's edge, so YouTube is asked at most about once an hour.
 */

const CHANNELS: Record<string, string> = {
  'rc-profits': 'UC9sAXuosQ1K7ZPL_3Ok7S6g', // https://www.youtube.com/@RC.Profits
}
const MAX_VIDEOS = 6

interface CreatorVideo { youtube_id: string; title: string; published: string; channel: string }

const decode = (s: string) => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&')

function parseFeed(xml: string): CreatorVideo[] {
  const channel = decode(xml.match(/<author>\s*<name>([^<]*)<\/name>/)?.[1] ?? '')
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].flatMap(([, entry]) => {
    const id = entry.match(/<yt:videoId>([\w-]{6,})<\/yt:videoId>/)?.[1]
    const title = entry.match(/<title>([^<]*)<\/title>/)?.[1]
    const published = entry.match(/<published>([^<]*)<\/published>/)?.[1] ?? ''
    return id && title ? [{ youtube_id: id, title: decode(title), published, channel }] : []
  })
}

/** a Short answers its /shorts/ address directly; a normal video is sent on to /watch */
async function isShort(id: string): Promise<boolean> {
  try {
    const r = await fetch(`https://www.youtube.com/shorts/${id}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(4000) })
    return r.status === 200
  } catch {
    return false
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const key = typeof req.query.channel === 'string' ? req.query.channel : 'rc-profits'
  const channelId = CHANNELS[key]
  if (!channelId) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(400).json({ error: 'Unknown channel.' })
  }
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) throw new Error(`YouTube answered ${r.status}`)
    const all = parseFeed(await r.text())
    // newest first (the feed already is), skipping Shorts, until there are enough
    const videos: CreatorVideo[] = []
    for (let i = 0; i < all.length && videos.length < MAX_VIDEOS; i += 4) {
      const batch = all.slice(i, i + 4)
      const shorts = await Promise.all(batch.map(v => isShort(v.youtube_id)))
      batch.forEach((v, j) => { if (!shorts[j] && videos.length < MAX_VIDEOS) videos.push(v) })
    }
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    return res.status(200).json({ channel: all[0]?.channel ?? '', url: `https://www.youtube.com/channel/${channelId}/videos`, videos })
  } catch (e) {
    res.setHeader('Cache-Control', 'public, s-maxage=300')
    return res.status(502).json({ error: e instanceof Error ? e.message : 'Could not read the channel.' })
  }
}
