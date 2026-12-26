import React, { useState, useEffect, useRef } from 'react'
import { useOptionalWindowManager } from '../../desktop/windowStore'
import type { AppId } from '../registry'
import { motion } from 'framer-motion'
import {
  Youtube,
  Play,
  X,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2
} from 'lucide-react'
import { Card } from '../../components/ui/Card'
import { Spinner } from '../../components/ui/Spinner'
import { AppIcon } from '../../desktop/AppIcon'
import { useVideos } from '../../hooks/useVideos'
import type { Video } from '../../types'

// ── Tool cards config ─────────────────────────
const TOOLS = [
  {
    id: 'earnings',
    app: 'earnings' as AppId,
    label: 'Earnings Calculator',
    description: 'Estimate your earnings per block, day, month and year based on your mining power and league.',
  },
  {
    id: 'merge',
    app: 'merge' as AppId,
    label: 'Merges',
    description: 'Plan part and miner merges, and compare crafting with marketplace prices and Forge discount.',
  },
  {
    id: 'simulator',
    app: 'simulator' as AppId,
    label: 'Room Simulator',
    description: 'Fetch or paste your room and inventory, then optimize it for your league.',
  },
  {
    id: 'miners',
    app: 'miners' as AppId,
    label: 'Miner Collection',
    description: 'Search every miner, compare power, bonus, and rarities, and open marketplace listings.',
  },
  {
    id: 'hamsters',
    app: 'hamsters' as AppId,
    label: 'Expedition',
    description: 'Browse hamsters and sets, compare stats, and plan expeditions.',
  },
  {
    id: 'events',
    app: 'events' as AppId,
    label: 'Events',
    description: 'Track event progress, levels, tasks, rewards, and history.',
  },
  {
    id: 'achievements',
    app: 'achievements' as AppId,
    label: 'Achievements',
    description: 'Browse RollerCoin achievements and track your progress.',
  },
  {
    id: 'season_pass',
    app: 'season_pass' as AppId,
    label: 'Season Pass',
    description: 'Every level of the current RollerCoin Season Pass, with free and gold pass rewards and totals.',
  },
  {
    id: 'blog',
    app: 'blog' as AppId,
    label: 'RollerCoin Blog',
    description: 'Search and filter RollerCoin blog posts.',
  },
]

/**
 * A carousel strip: every card in one row, `count` of them showing, slid so card `index` is first. Moving one
 * card at a time is a single smooth slide (no cards popping in and out), and quick clicks can't tangle it.
 */
function Strip<T>({ items, count, index, keyOf, render }: { items: T[]; count: number; index: number; keyOf: (t: T) => string | number; render: (t: T) => React.ReactNode }) {
  const pct = 100 / Math.max(1, count)
  return (
    // clipped inside the arrows' space, so the cards next to the shown ones don't peek in
    <div className="w-full min-w-0 px-6 py-1">
      <div className="overflow-hidden">
        <div className="-mx-2 flex transition-transform duration-500 ease-in-out" style={{ transform: `translateX(-${index * pct}%)` }}>
          {/* no dark drop shadow on the cards: the strip cuts it off at its edges and neighbours' shadows darken the gaps
              (the cards looked like they sat on a darker panel); hover glows still show */}
          {items.map(t => <div key={keyOf(t)} className="shrink-0 px-2 [&>*]:shadow-none" style={{ width: `${pct}%` }}>{render(t)}</div>)}
        </div>
      </div>
    </div>
  )
}
/** the furthest a strip can slide: its last card at the right end */
const lastStart = (n: number, count: number) => Math.max(0, n - count)

// how many cards fit, by the width of the About window's content (not the whole screen: the window can be small)
const TOOL_BREAKPOINTS: [number, number][] = [[1150, 4], [820, 3], [540, 2]]
const VIDEO_BREAKPOINTS: [number, number][] = [[900, 3], [540, 2]]

function getCarouselVisibleCount(width: number, breakpoints: [number, number][]) {
  return breakpoints.find(([minWidth]) => width >= minWidth)?.[1] ?? 1
}

function useCarouselVisibleCount(breakpoints: [number, number][], width: number) {
  return getCarouselVisibleCount(width, breakpoints)
}

/** the width of an element, kept up to date as its window is resized */
function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(() => window.innerWidth)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width))
    ro.observe(el)
    setWidth(el.getBoundingClientRect().width)
    return () => ro.disconnect()
  }, [])
  return [ref, width] as const
}

// ── Video Modal ───────────────────────────────
function VideoModal({
  video,
  startAt = 0,
  onMinimize,
  onClose,
}: {
  video: Video
  startAt?: number
  onMinimize: (seconds: number) => void
  onClose: () => void
}) {
  const modalCurrentTimeRef = useRef(startAt)
  const iframeRef = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    modalCurrentTimeRef.current = startAt
  }, [startAt])

  useEffect(() => {
    const sendHandshake = () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        try {
          iframeRef.current.contentWindow.postMessage(
            JSON.stringify({
              event: 'listening',
              id: 1,
              channel: 'widget',
            }),
            '*'
          )
        } catch (e) {
          // Safe catch
        }
      }
    }

    sendHandshake()
    const handshakeInterval = setInterval(sendHandshake, 800)

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube.com') return
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
        if (data) {
          if (data.event === 'onReady' || data.event === 'initialDelivery' || data.event === 'infoDelivery') {
            clearInterval(handshakeInterval)
          }
          if (data.info && typeof data.info.currentTime === 'number') {
            modalCurrentTimeRef.current = Math.floor(data.info.currentTime)
          }
        }
      } catch (e) {
        // Safe catch
      }
    }
    window.addEventListener('message', handleMessage)
    return () => {
      clearInterval(handshakeInterval)
      window.removeEventListener('message', handleMessage)
    }
  }, [])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="relative w-full max-w-3xl bg-tint-1a1328 rounded-2xl border border-slate-700/50 overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between p-4 border-b border-slate-700/50">
          <h3 className="font-display font-semibold text-white truncate pr-4">{video.title}</h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => onMinimize(modalCurrentTimeRef.current)}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition-colors"
              title="Make small (play inline)"
            >
              <Minimize2 className="h-4 w-4" />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-white transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="aspect-video bg-black">
          <iframe
            ref={iframeRef}
            src={`https://www.youtube.com/embed/${video.youtube_id}?autoplay=1&enablejsapi=1&rel=0${
              startAt > 0 ? `&start=${Math.floor(startAt)}` : ''
            }`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="w-full h-full"
          />
        </div>
      </motion.div>
    </div>
  )
}

// ── Video Card ────────────────────────────────
function VideoCard({
  video,
  initialStartAt,
  onMaximize,
  onPlayStateChange,
}: {
  video: Video
  initialStartAt?: number
  onMaximize: (startAtSeconds?: number) => void
  onPlayStateChange: (playing: boolean) => void
}) {
  const [imgError, setImgError] = useState(false)
  const [isPlayingInline, setIsPlayingInline] = useState(false)
  const inlineCurrentTimeRef = useRef(initialStartAt || 0)
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [iframeStartAt, setIframeStartAt] = useState<number>(initialStartAt || 0)
  const thumbnail = `https://img.youtube.com/vi/${video.youtube_id}/maxresdefault.jpg`
  const fallback = `https://img.youtube.com/vi/${video.youtube_id}/hqdefault.jpg`

  // Auto-play when returning/resuming from modal at specific seconds
  useEffect(() => {
    if (typeof initialStartAt === 'number' && initialStartAt >= 0) {
      setIframeStartAt(initialStartAt)
      setIsPlayingInline(true)
      inlineCurrentTimeRef.current = initialStartAt
      onPlayStateChange(true)
    }
  }, [initialStartAt])

  // Track the actual playback time accurately using postMessage API handshake
  useEffect(() => {
    if (!isPlayingInline) return

    const sendHandshake = () => {
      if (iframeRef.current && iframeRef.current.contentWindow) {
        try {
          iframeRef.current.contentWindow.postMessage(
            JSON.stringify({
              event: 'listening',
              id: 1,
              channel: 'widget',
            }),
            '*'
          )
        } catch (e) {
          // Safe catch
        }
      }
    }

    sendHandshake()
    const handshakeInterval = setInterval(sendHandshake, 800)

    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== 'https://www.youtube.com') return
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
        if (data) {
          if (data.event === 'onReady' || data.event === 'initialDelivery' || data.event === 'infoDelivery') {
            clearInterval(handshakeInterval)
          }
          if (data.info && typeof data.info.currentTime === 'number') {
            inlineCurrentTimeRef.current = Math.floor(data.info.currentTime)
          }
        }
      } catch (e) {
        // Safe catch
      }
    }
    window.addEventListener('message', handleMessage)
    return () => {
      clearInterval(handshakeInterval)
      window.removeEventListener('message', handleMessage)
    }
  }, [isPlayingInline])

  const startPlaying = (e: React.MouseEvent) => {
    e.stopPropagation()
    setIframeStartAt(0)
    setIsPlayingInline(true)
    inlineCurrentTimeRef.current = 0
    onPlayStateChange(true)
  }

  const stopPlaying = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    setIsPlayingInline(false)
    inlineCurrentTimeRef.current = 0
    onPlayStateChange(false)
  }

  const handleMaximize = (e: React.MouseEvent) => {
    e.stopPropagation()
    const elapsed = inlineCurrentTimeRef.current
    setIsPlayingInline(false)
    onPlayStateChange(false)
    onMaximize(elapsed)
  }

  return (
    <motion.div className="group relative">
      {/* no dark drop shadow and no lift on hover: these cards sit in a carousel, which cut both off at its edges (and the
          shadows darkened the gaps) */}
      <div className="relative rounded-xl overflow-hidden border border-slate-700/50 bg-tint-1a1328 hover:border-red-500/40 transition-all duration-200">
        {isPlayingInline ? (
          <div className="relative aspect-video w-full bg-black">
            <iframe
              ref={iframeRef}
              src={`https://www.youtube.com/embed/${video.youtube_id}?autoplay=1&enablejsapi=1&rel=0${
                iframeStartAt > 0 ? `&start=${iframeStartAt}` : ''
              }`}
              title={video.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full"
            />
            {/* Control triggers */}
            <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
              <button
                onClick={handleMaximize}
                className="p-1.5 rounded-lg bg-black/85 hover:bg-red-600 border border-slate-700 hover:border-red-500 text-white transition-all shadow-md"
                title="Watch Larger"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={stopPlaying}
                className="p-1.5 rounded-lg bg-black/85 hover:bg-slate-700 border border-slate-700 text-white transition-all shadow-md"
                title="Close Player"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="relative aspect-video bg-slate-800 overflow-hidden">
            <img
              src={imgError ? fallback : thumbnail}
              alt={video.title}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-102"
              onError={() => setImgError(true)}
            />
            {/* Custom hover menu choices (just beautiful circular icon buttons) */}
            <div className="absolute inset-0 bg-black/60 flex items-center justify-center gap-4 px-3 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
              <button
                onClick={startPlaying}
                className="flex items-center justify-center h-12 w-12 rounded-full bg-red-600 hover:bg-red-500 text-white shadow-lg transition-all transform hover:scale-110 shrink-0"
                title="Play Inline"
              >
                <Play className="h-5 w-5 fill-white ml-0.5" />
              </button>
              <button
                onClick={handleMaximize}
                className="flex items-center justify-center h-12 w-12 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-slate-600 shadow-lg transition-all transform hover:scale-110 shrink-0"
                title="Expand"
              >
                <Maximize2 className="h-5 w-5" />
              </button>
            </div>
            <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 bg-black/70 rounded-md">
              <Youtube className="h-3 w-3 text-red-500" />
              <span className="text-[10px] text-white font-medium">YouTube</span>
            </div>
          </div>
        )}
        <div className="p-3">
          <p className="text-sm font-medium text-slate-200 line-clamp-2 group-hover:text-white transition-colors">
            {video.title}
          </p>
        </div>
      </div>
    </motion.div>
  )
}

// ── Latest uploads (read from the creator's YouTube channel) ──
/** RC Profits' newest videos (no Shorts), from /api/youtube/creator-videos; new uploads appear on their own */
function useCreatorVideos() {
  const [videos, setVideos] = useState<Video[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/youtube/creator-videos', { signal: controller.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { videos?: { youtube_id: string; title: string; published: string }[] }) => {
        setVideos((d.videos ?? []).map((v, i) => ({ id: `yt-${v.youtube_id}`, youtube_id: v.youtube_id, title: v.title, order_index: i, created_at: v.published, deleted_at: null })))
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [])
  return { videos, loading, failed }
}

/** a second row of videos with its own carousel: RC Profits' latest uploads */
function LatestVideosRow({ onMaximize, width }: { onMaximize: (video: Video, startAt: number) => void; width: number }) {
  const { videos, loading, failed } = useCreatorVideos()
  const count = useCarouselVisibleCount(VIDEO_BREAKPOINTS, width)
  const end = lastStart(videos.length, count)
  const [index, setIndex] = useState(0)
  const [hovered, setHovered] = useState(false)
  const [playing, setPlaying] = useState(false)
  const next = () => setIndex(i => (i >= end ? 0 : i + 1))
  const prev = () => setIndex(i => (i <= 0 ? end : i - 1))
  useEffect(() => { setIndex(i => Math.min(i, end)) }, [end])
  useEffect(() => {
    if (!videos.length || hovered || playing) return
    const t = setTimeout(next, 10000)
    return () => clearTimeout(t)
  }, [videos, index, hovered, playing, end]) // eslint-disable-line react-hooks/exhaustive-deps
  // nothing to show (or YouTube can't be reached): leave the row out
  if (failed || (!loading && !videos.length)) return null
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3 px-6">
        <div className="flex items-center gap-2">
          <Youtube className="h-5 w-5 text-red-500" />
          <h2 className="font-display font-bold text-xl text-white">Latest Videos</h2>
        </div>
        <a href="https://www.youtube.com/@RC.Profits/videos" target="_blank" rel="noopener noreferrer"
          className="text-sm font-semibold text-slate-400 hover:text-red-400 transition-colors">
          By: RC Profits
        </a>
      </div>
      {loading ? (
        <div className="flex justify-center py-12"><Spinner size="lg" label="Loading videos..." /></div>
      ) : (
        <>
          <div onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} className="relative flex items-center group/videos">
            <Strip items={videos} count={count} index={index} keyOf={v => v.id} render={v => (
              <VideoCard video={v} onMaximize={elapsed => onMaximize(v, elapsed || 0)} onPlayStateChange={setPlaying} />
            )} />
          </div>
          {end > 0 && (
            <div className="mt-2 flex items-center justify-center gap-3">
              <button onClick={prev} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white" aria-label="Previous video"><ChevronLeft className="h-4 w-4" /></button>
              <div className="flex items-center gap-1.5">
                {videos.slice(0, end + 1).map((_, i) => (
                  <button key={i} onClick={() => setIndex(i)} aria-label={`Go to video ${i + 1}`}
                    className={`h-2 rounded-full transition-all duration-300 ${index === i ? 'w-6 bg-red-500' : 'w-2 bg-slate-700 hover:bg-slate-600'}`} />
                ))}
              </div>
              <button onClick={next} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white" aria-label="Next video"><ChevronRight className="h-4 w-4" /></button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

// ── Dashboard ─────────────────────────────────

/**
 * The tools, most used first (every visitor's opens, counted on the server; only the order comes back, never the
 * numbers). The last order is kept in the browser so the cards don't jump around while it loads.
 */
const LS_TOOL_ORDER = 'rollertoolkit_tool_order'
function sortTools(order: string[]) {
  const rank = (app: string) => { const i = order.indexOf(app); return i < 0 ? order.length : i }
  return [...TOOLS].sort((a, b) => rank(a.app) - rank(b.app))   // a stable sort: tools with no count keep their place
}
function useToolOrder() {
  const [tools, setTools] = useState(() => {
    try { return sortTools(JSON.parse(localStorage.getItem(LS_TOOL_ORDER) ?? '[]')) } catch { return TOOLS }
  })
  useEffect(() => {
    // the order changes once a day (00:00 UTC): asked again only on a new UTC day
    const today = new Date().toISOString().slice(0, 10)
    try { if (localStorage.getItem(LS_TOOL_ORDER + '_day') === today) return } catch { /* ask */ }
    const controller = new AbortController()
    fetch('/api/youtube/creator-videos?tools=order', { signal: controller.signal })
      .then(r => r.json())
      .then((j: { order?: unknown }) => {
        if (!Array.isArray(j.order) || !j.order.length) return
        const order = j.order.map(String)
        try { localStorage.setItem(LS_TOOL_ORDER, JSON.stringify(order)); localStorage.setItem(LS_TOOL_ORDER + '_day', today) } catch { /* storage off */ }
        setTools(sortTools(order))
      })
      .catch(() => { /* keep the order shown */ })
    return () => controller.abort()
  }, [])
  return tools
}

export default function Dashboard() {
  const tools = useToolOrder()
  const windows = useOptionalWindowManager()
  const { videos, loading: videosLoading, error: videosError, refetch: refetchVideos } = useVideos()
  const [activeVideo, setActiveVideo] = useState<Video | null>(null)
  const [videoStartSeconds, setVideoStartSeconds] = useState(0)
  const [inlineIsPlaying, setInlineIsPlaying] = useState(false)

  // Sub-states to handle resuming back to inline player when minimizing
  const [resumingVideoId, setResumingVideoId] = useState<string | null>(null)
  const [resumeStartSeconds, setResumeStartSeconds] = useState(0)

  const [activeToolIndex, setActiveToolIndex] = useState(0)
  const [activeVideoIndex, setActiveVideoIndex] = useState(0)
  const [isToolsHovered, setIsToolsHovered] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const [rootRef, width] = useElementWidth<HTMLDivElement>()
  const wide = width >= 640
  const visibleToolCount = useCarouselVisibleCount(TOOL_BREAKPOINTS, width)
  const visibleVideoCount = useCarouselVisibleCount(VIDEO_BREAKPOINTS, width)

  // one card at a time; past the last position it goes back to the start (and the other way)
  const toolEnd = lastStart(tools.length, visibleToolCount)
  const videoEnd = lastStart(videos?.length ?? 0, visibleVideoCount)
  const nextTool = () => setActiveToolIndex(prev => (prev >= toolEnd ? 0 : prev + 1))
  const prevTool = () => setActiveToolIndex(prev => (prev <= 0 ? toolEnd : prev - 1))
  const nextVideo = () => { if (videos?.length) setActiveVideoIndex(prev => (prev >= videoEnd ? 0 : prev + 1)) }
  const prevVideo = () => { if (videos?.length) setActiveVideoIndex(prev => (prev <= 0 ? videoEnd : prev - 1)) }
  // a wider or narrower window shows more or fewer cards: stay within the positions there are
  useEffect(() => { setActiveToolIndex(i => Math.min(i, toolEnd)) }, [toolEnd])
  useEffect(() => { setActiveVideoIndex(i => Math.min(i, videoEnd)) }, [videoEnd])

  const getVisibleTools = (count: number) => {
    return Array.from({ length: count }, (_, i) => tools[(activeToolIndex + i) % tools.length])
  }

  const getVisibleVideos = (count: number) => {
    if (!videos || videos.length === 0) return []
    const n = videos.length
    return Array.from({ length: Math.min(count, n) }, (_, i) => videos[(activeVideoIndex + i) % n])
  }

  useEffect(() => {
    if (isToolsHovered) return
    const timer = setTimeout(nextTool, 10000)
    return () => clearTimeout(timer)
  }, [activeToolIndex, isToolsHovered, toolEnd]) // eslint-disable-line react-hooks/exhaustive-deps

  // 10s Auto-Advance with timer reset on interaction (depends on activeVideoIndex or active inline playing or hovering)
  useEffect(() => {
    if (!videos || videos.length === 0 || activeVideo !== null || inlineIsPlaying || isHovered) return

    const timer = setTimeout(nextVideo, 10000)
    return () => clearTimeout(timer)
  }, [videos, activeVideo, activeVideoIndex, inlineIsPlaying, isHovered, videoEnd]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    // data-nosnippet: Google doesn't quote the dashboard (its tagline, the tool cards) under a search result, so each
    // page's result shows that page's own description; the text still counts for search
    <div ref={rootRef} data-nosnippet="" className="space-y-8">

      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className={`relative ${wide ? 'mx-6' : 'mx-2'} overflow-hidden rounded-3xl bg-gradient-to-br from-tint-1a1328 via-tint-201734 to-tint-1a1328 border border-slate-700/50 ${wide ? 'p-10' : 'p-6'}`}
      >
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: `linear-gradient(rgb(var(--c-purple-500)/0.08) 1px, transparent 1px),
                              linear-gradient(90deg, rgb(var(--c-purple-500)/0.08) 1px, transparent 1px)`,
            backgroundSize: '40px 40px',
          }}
        />
        <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-purple-500/10 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-purple-500/5 blur-3xl" />

        <div className="relative z-10 min-w-0">
          <div className="min-w-0">
            <h2 className={`font-display font-bold ${wide ? 'text-5xl' : 'text-3xl'} text-white mb-3 leading-tight break-words`}>
              Roller<span className="text-purple-400">Toolkit</span>
            </h2>
            <p className={`text-slate-400 ${wide ? 'text-lg' : 'text-base'} max-w-xl leading-relaxed`}>
              Free tools for RollerCoin players: calculate earnings with live block rewards, optimize your room,
              browse every miner and hamster, plan merges, and follow events.
            </p>
          </div>
        </div>
      </motion.div>

      {/* Tools */}
      <div>
        <div className="mb-4 flex items-center justify-between px-6">
          <h2 className="font-display font-bold text-xl text-white">Tools</h2>
          <span className={`text-sm text-slate-500 ${visibleToolCount >= tools.length ? 'hidden' : ''}`}>Tool {activeToolIndex + 1} of {tools.length}</span>
        </div>
        <div
          onMouseEnter={() => setIsToolsHovered(true)}
          onMouseLeave={() => setIsToolsHovered(false)}
          className="relative flex items-center group/tools"
        >
          <Strip items={tools} count={visibleToolCount} index={activeToolIndex} keyOf={tool => tool.id} render={tool => (
            // one look for every tool card, the same purple gradient as the intro and footer panels and a purple edge
            // (a grey one stood out against the purple background); no dark drop shadow (the carousel cut it off at its edges
            // and neighbouring cards' shadows darkened the gap, so the cards looked like they sat on a darker panel); a purple
            // glow on hover; no lift (the carousel clips
            // anything above its box, which cut off the lifted card's top border)
            <Card
              glow
              className="h-full cursor-pointer border-purple-500/20 shadow-none bg-gradient-to-br from-tint-1a1328 via-tint-201734 to-tint-1a1328 transition-all duration-300"
              onClick={() => windows?.open(tool.app)}
            >
              <div className="flex h-full flex-col gap-3.5 p-5">
                <div className="flex items-center gap-3">
                  <AppIcon id={tool.app} size={44} className="shrink-0" />
                  <h3 className="font-display text-base font-semibold leading-tight text-white">{tool.label}</h3>
                </div>
                <p className="flex-1 text-sm leading-relaxed text-slate-400">{tool.description}</p>
              </div>
            </Card>
          )} />
        </div>
        <div className="mt-2 flex items-center justify-center gap-3">
          <button onClick={prevTool} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white" aria-label="Previous tool"><ChevronLeft className="h-4 w-4" /></button>
          <div className="flex items-center gap-1.5">
          {tools.slice(0, toolEnd + 1).map((tool, idx) => (
            <button
              key={tool.id}
              onClick={() => setActiveToolIndex(idx)}
              className={`h-2 rounded-full transition-all duration-300 ${
                activeToolIndex === idx ? 'w-6 bg-purple-500' : 'w-2 bg-slate-700 hover:bg-slate-600'
              }`}
              aria-label={`Go to tool ${idx + 1}: ${tool.label}`}
              aria-current={activeToolIndex === idx ? 'true' : undefined}
            />
          ))}
          </div>
          <button onClick={nextTool} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white" aria-label="Next tool"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      {/* Video guides Carousel */}
      <div>
        <div className="mb-4 flex flex-wrap items-center gap-3 px-6">
          <div className="flex items-center gap-2">
            <Youtube className="h-5 w-5 text-red-500" />
            <h2 className="font-display font-bold text-xl text-white">RollerCoin 101</h2>
          </div>
          <a
            href="https://www.youtube.com/@RC.Profits"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-semibold text-slate-400 hover:text-red-400 transition-colors"
          >
            By: RC Profits
          </a>
        </div>

        {videosLoading ? (
          <div className="flex justify-center py-12">
            <Spinner size="lg" label="Loading videos..." />
          </div>
        ) : videosError ? (
          <div className="text-center py-12 rounded-2xl bg-tint-1a1328/30 border border-slate-800">
            <p role="alert" className="break-words text-slate-400 text-sm">Couldn't load video guides: {videosError}</p>
            <button onClick={refetchVideos} className="mt-2 text-sm font-medium text-purple-400 hover:text-purple-300">
              Try again
            </button>
          </div>
        ) : videos.length === 0 ? (
          <div className="text-center py-12 text-slate-500 rounded-2xl bg-tint-1a1328/30 border border-slate-800">
            No video guides available
          </div>
        ) : (
          <div
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            className="relative flex items-center group/videos"
          >
            {/* Video content */}
            <Strip items={videos} count={visibleVideoCount} index={activeVideoIndex} keyOf={video => video.id} render={video => (
              <VideoCard
                video={video}
                initialStartAt={resumingVideoId === video.id ? resumeStartSeconds : undefined}
                onMaximize={(elapsed) => {
                  setVideoStartSeconds(elapsed || 0)
                  setActiveVideo(video)
                  // Clear resume state when going full screen
                  setResumingVideoId(null)
                  setResumeStartSeconds(0)
                }}
                onPlayStateChange={(playing) => {
                  setInlineIsPlaying(playing)
                  if (!playing && resumingVideoId === video.id) {
                    // If they stopped inline play, clear the resume states to prevent looping
                    setResumingVideoId(null)
                    setResumeStartSeconds(0)
                  }
                }}
              />
            )} />

          </div>
        )}

        {/* Video Dots */}
        {!videosLoading && videos && videos.length > 0 && (
          <div className="mt-2 flex items-center justify-center gap-3">
            <button onClick={prevVideo} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white" aria-label="Previous video"><ChevronLeft className="h-4 w-4" /></button>
            <div className="flex items-center gap-1.5">
            {videos.slice(0, videoEnd + 1).map((_, idx) => (
              <button
                key={idx}
                onClick={() => setActiveVideoIndex(idx)}
                className={`h-2 rounded-full transition-all duration-300 ${
                  activeVideoIndex === idx ? 'w-6 bg-red-500' : 'w-2 bg-slate-700 hover:bg-slate-600'
                }`}
                aria-label={`Go to video ${idx + 1}`}
              />
            ))}
            </div>
            <button onClick={nextVideo} className="shrink-0 p-1 text-slate-400 transition-colors hover:text-white" aria-label="Next video"><ChevronRight className="h-4 w-4" /></button>
          </div>
        )}
      </div>

      {/* the creator's newest uploads, picked up from YouTube automatically */}
      <LatestVideosRow width={width} onMaximize={(video, startAt) => { setVideoStartSeconds(startAt); setActiveVideo(video); setResumingVideoId(null); setResumeStartSeconds(0) }} />

      {/* Video modal */}
      {activeVideo && (
        <VideoModal
          video={activeVideo}
          startAt={videoStartSeconds}
          onMinimize={(elapsed) => {
            setResumingVideoId(activeVideo.id)
            setResumeStartSeconds(elapsed)
            setActiveVideo(null)
          }}
          onClose={() => {
            setActiveVideo(null)
            setVideoStartSeconds(0)
            setResumingVideoId(null)
            setResumeStartSeconds(0)
          }}
        />
      )}
    </div>
  )
}
