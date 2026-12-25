import type { VercelRequest, VercelResponse } from '../_vercel.js'
import { createServiceSupabase } from '../rollercoin/_supabase.js'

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

/** "1 day ago", "3 weeks ago" → about when that was */
function agoToIso(label: string): string {
  const m = label.match(/(\d+)\s*(second|minute|hour|day|week|month|year)/i)
  if (!m) return ''
  const sec = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 }[m[2].toLowerCase() as 'day']
  return new Date(Date.now() - Number(m[1]) * sec * 1000).toISOString()
}

/**
 * The channel's "Videos" tab (no Shorts there), read from the page's ytInitialData. Used first: YouTube's
 * channel feed has been answering 503 for a while.
 */
async function fromVideosTab(channelId: string): Promise<{ channel: string; videos: CreatorVideo[] }> {
  const r = await fetch(`https://www.youtube.com/channel/${channelId}/videos?hl=en&gl=US`, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'SOCS=CAI; CONSENT=YES+1' },
    signal: AbortSignal.timeout(8000),
  })
  if (!r.ok) throw new Error(`YouTube answered ${r.status}`)
  const html = await r.text()
  const start = html.indexOf('var ytInitialData = ')
  const end = start < 0 ? -1 : html.indexOf(';</script>', start)
  if (start < 0 || end < 0) throw new Error('No video list on the page')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: any = JSON.parse(html.slice(start + 'var ytInitialData = '.length, end))
  const channel: string = data?.metadata?.channelMetadataRenderer?.title ?? ''
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const tab = (data?.contents?.twoColumnBrowseResultsRenderer?.tabs ?? []).find((t: any) => t.tabRenderer?.selected)?.tabRenderer
  const items: unknown[] = tab?.content?.richGridRenderer?.contents ?? []
  const videos: CreatorVideo[] = []
  for (const it of items) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c: any = (it as any)?.richItemRenderer?.content
    const lockup = c?.lockupViewModel
    const old = c?.videoRenderer
    if (lockup?.contentId && lockup.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const meta = lockup.metadata?.lockupMetadataViewModel
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parts: any[] = (meta?.metadata?.contentMetadataViewModel?.metadataRows ?? []).flatMap((row: any) => row.metadataParts ?? [])
      const ago = parts.map(p => p.accessibilityLabel ?? p.text?.content ?? '').find(t => /ago/i.test(t)) ?? ''
      videos.push({ youtube_id: lockup.contentId, title: meta?.title?.content ?? '', published: agoToIso(ago), channel })
    } else if (old?.videoId) {
      videos.push({ youtube_id: old.videoId, title: old.title?.runs?.[0]?.text ?? '', published: agoToIso(old.publishedTimeText?.simpleText ?? ''), channel })
    }
    if (videos.length >= MAX_VIDEOS) break
  }
  if (!videos.length) throw new Error('No videos found on the page')
  return { channel, videos }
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

/**
 * GET ?tools=order: the About page's tools, most used first, from app_usage (every visitor's opens). Only the order
 * is sent, never the counts (visitors can't read the table). Cached at Vercel's edge until the next 00:00 UTC, so the
 * order changes once a day.
 */
async function toolOrder(res: VercelResponse) {
  try {
    const { data, error } = await createServiceSupabase().from('app_usage').select('app, opens').order('opens', { ascending: false })
    if (error) throw error
    const now = new Date()
    const untilMidnight = Math.max(60, Math.floor((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 1000))
    res.setHeader('Cache-Control', `public, s-maxage=${untilMidnight}, stale-while-revalidate=300`)
    return res.status(200).json({ order: (data ?? []).map(r => String(r.app)) })
  } catch {
    res.setHeader('Cache-Control', 'public, s-maxage=300')
    return res.status(200).json({ order: [] })   // the default order, then
  }
}

/** playlists the About page shows, by a short name (only these can be asked for) */
const PLAYLISTS: Record<string, string> = {
  'rc-101': 'PLJKDTgAOB18DWbG2H9G4mA-VBzEok6APr', // Rollercoin 101: Ultimate Guide for Beginners
}
const YT_HEADERS = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9', Cookie: 'SOCS=CAI; CONSENT=YES+1' }

/** every video of a playlist in the playlist's own order, from its page (the feed only has the first 15) */
async function fromPlaylistPage(listId: string): Promise<{ title: string; videos: { youtube_id: string; title: string }[] }> {
  const r = await fetch(`https://www.youtube.com/playlist?list=${listId}&hl=en&gl=US`, { headers: YT_HEADERS, signal: AbortSignal.timeout(8000) })
  if (!r.ok) throw new Error(`YouTube answered ${r.status}`)
  const html = await r.text()
  const start = html.indexOf('var ytInitialData = ')
  const end = start < 0 ? -1 : html.indexOf(';</script>', start)
  if (start < 0 || end < 0) throw new Error('No video list on the page')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data: any = JSON.parse(html.slice(start + 'var ytInitialData = '.length, end))
  const videos: { youtube_id: string; title: string }[] = []
  // the playlist's rows, wherever they sit in the page's data (YouTube moves things around)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return
    // the older layout (playlistVideoRenderer) and the one YouTube uses now (lockupViewModel)
    const v = node.playlistVideoRenderer
    const l = node.lockupViewModel
    const id: string | undefined = v?.videoId ?? (l?.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO' ? l.contentId : undefined)
    if (id) {
      const title = (v ? v.title?.runs?.map((x: { text: string }) => x.text).join('') ?? v.title?.simpleText : l.metadata?.lockupMetadataViewModel?.title?.content) ?? ''
      if (title && !videos.some(x => x.youtube_id === id)) videos.push({ youtube_id: id, title: String(title).trim() })
      return
    }
    for (const k in node) walk(node[k])
  }
  walk(data)
  if (!videos.length) throw new Error('No videos in the playlist')
  return { title: data?.metadata?.playlistMetadataRenderer?.title ?? '', videos }
}

/** GET ?playlist=rc-101: the playlist's videos in its order (cached for an hour) */
async function playlist(key: string, res: VercelResponse) {
  const listId = PLAYLISTS[key]
  if (!listId) { res.setHeader('Cache-Control', 'no-store'); return res.status(400).json({ error: 'Unknown playlist.' }) }
  const url = `https://www.youtube.com/playlist?list=${listId}`
  try {
    const page = await fromPlaylistPage(listId)
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    return res.status(200).json({ title: page.title, url, videos: page.videos })
  } catch { /* fall back to the playlist feed */ }
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?playlist_id=${listId}`, { signal: AbortSignal.timeout(6000) })
    if (!r.ok) throw new Error(`YouTube answered ${r.status}`)
    const xml = await r.text()
    const videos = parseFeed(xml).map(v => ({ youtube_id: v.youtube_id, title: v.title }))
    const title = decode(xml.match(/<title>([^<]*)<\/title>/)?.[1] ?? '')
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    return res.status(200).json({ title, url, videos })
  } catch (e) {
    res.setHeader('Cache-Control', 'public, s-maxage=300')
    return res.status(502).json({ error: e instanceof Error ? e.message : 'Could not read the playlist.' })
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.query.tools === 'order') return toolOrder(res)
  if (typeof req.query.playlist === 'string') return playlist(req.query.playlist, res)
  const key = typeof req.query.channel === 'string' ? req.query.channel : 'rc-profits'
  const channelId = CHANNELS[key]
  if (!channelId) {
    res.setHeader('Cache-Control', 'no-store')
    return res.status(400).json({ error: 'Unknown channel.' })
  }
  try {
    const tabbed = await fromVideosTab(channelId)
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400')
    return res.status(200).json({ channel: tabbed.channel, url: `https://www.youtube.com/channel/${channelId}/videos`, videos: tabbed.videos })
  } catch { /* fall back to the channel feed */ }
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
