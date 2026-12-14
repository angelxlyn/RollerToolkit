import React, { useState, useEffect, useRef } from 'react'
import { useOptionalWindowManager } from '../../desktop/windowStore'
import type { AppId } from '../registry'
import { motion, AnimatePresence } from 'framer-motion'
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
    description: 'Simulate your crypto earnings per block, day, month, and year based on your mining power and league.',
    border: 'border-purple-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(168,85,247,0.15)]',
  },
  {
    id: 'merge',
    app: 'merge' as AppId,
    label: 'Merges',
    description: 'Find the cheapest way to merge parts up a rarity — craft vs. buy with real marketplace prices — and plan miner merges step by step.',
    border: 'border-blue-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(59,130,246,0.15)]',
  },
  {
    id: 'simulator',
    app: 'simulator' as AppId,
    label: 'Room Simulator',
    description: 'Fetch or paste your room and inventory, optimize it for your league, then fine-tune it by hand.',
    border: 'border-purple-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(168,85,247,0.15)]',
  },
  {
    id: 'miners',
    app: 'miners' as AppId,
    label: 'Miner Collection',
    description: 'Browse the miner collection, search by name, compare stats and rarities, and open marketplace listings.',
    border: 'border-green-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(34,197,94,0.15)]',
  },
  {
    id: 'hamsters',
    app: 'hamsters' as AppId,
    label: 'Hamsters / Expedition',
    description: 'Browse hamsters and sets, compare stats, and plan expeditions.',
    border: 'border-amber-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(245,158,11,0.15)]',
  },
  {
    id: 'events',
    app: 'events' as AppId,
    label: 'Events',
    description: 'Track event progress, levels, tasks, and rewards.',
    border: 'border-sky-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(14,165,233,0.15)]',
  },
  {
    id: 'achievements',
    app: 'achievements' as AppId,
    label: 'Achievements',
    description: 'Browse RollerCoin achievements and track your progress.',
    border: 'border-amber-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(245,158,11,0.15)]',
  },
  {
    id: 'season_pass',
    app: 'season_pass' as AppId,
    label: 'Season Pass',
    description: 'See season levels, free and pass rewards, and totals.',
    border: 'border-fuchsia-500/20',
    glow: 'hover:shadow-[0_0_24px_rgba(217,70,239,0.15)]',
  },
]

type SlideDirection = 1 | -1
const carouselCardSlide = {
  enter: (direction: SlideDirection) => ({ x: direction > 0 ? '100%' : '-100%' }),
  center: { x: 0 },
  exit: (direction: SlideDirection) => ({ x: direction > 0 ? '-100%' : '100%' }),
}
const TOOL_BREAKPOINTS: [number, number][] = [[1280, 4], [768, 3], [640, 2]]
const VIDEO_BREAKPOINTS: [number, number][] = [[1024, 3], [640, 2]]

function getCarouselVisibleCount(width: number, breakpoints: [number, number][]) {
  return breakpoints.find(([minWidth]) => width >= minWidth)?.[1] ?? 1
}

function useCarouselVisibleCount(breakpoints: [number, number][]) {
  const [count, setCount] = useState(() => getCarouselVisibleCount(window.innerWidth, breakpoints))

  useEffect(() => {
    const update = () => setCount(getCarouselVisibleCount(window.innerWidth, breakpoints))
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [breakpoints])

  return count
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
      if (!event.origin.includes('youtube.com')) return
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
        className="relative w-full max-w-3xl bg-[#1a1328] rounded-2xl border border-slate-700/50 overflow-hidden shadow-2xl"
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
      if (!event.origin.includes('youtube.com')) return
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
    <motion.div whileHover={{ y: -2 }} className="group relative">
      <div className="relative rounded-xl overflow-hidden border border-slate-700/50 bg-[#1a1328] hover:border-red-500/40 transition-all duration-200 shadow-lg">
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

// ── Dashboard ─────────────────────────────────
export default function Dashboard() {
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
  const [toolDirection, setToolDirection] = useState<SlideDirection>(1)
  const [videoDirection, setVideoDirection] = useState<SlideDirection>(1)
  const [isToolsHovered, setIsToolsHovered] = useState(false)
  const [isHovered, setIsHovered] = useState(false)
  const visibleToolCount = useCarouselVisibleCount(TOOL_BREAKPOINTS)
  const visibleVideoCount = useCarouselVisibleCount(VIDEO_BREAKPOINTS)

  const nextTool = () => {
    setToolDirection(1)
    setActiveToolIndex(prev => (prev === TOOLS.length - 1 ? 0 : prev + 1))
  }

  const prevTool = () => {
    setToolDirection(-1)
    setActiveToolIndex(prev => (prev === 0 ? TOOLS.length - 1 : prev - 1))
  }

  const nextVideo = () => {
    if (!videos || videos.length === 0) return
    setVideoDirection(1)
    setActiveVideoIndex((prev) => (prev === videos.length - 1 ? 0 : prev + 1))
  }

  const prevVideo = () => {
    if (!videos || videos.length === 0) return
    setVideoDirection(-1)
    setActiveVideoIndex((prev) => (prev === 0 ? videos.length - 1 : prev - 1))
  }

  const getVisibleTools = (count: number) => {
    return Array.from({ length: count }, (_, i) => TOOLS[(activeToolIndex + i) % TOOLS.length])
  }

  const getVisibleVideos = (count: number) => {
    if (!videos || videos.length === 0) return []
    const n = videos.length
    return Array.from({ length: Math.min(count, n) }, (_, i) => videos[(activeVideoIndex + i) % n])
  }

  useEffect(() => {
    if (isToolsHovered) return
    const timer = setTimeout(() => {
      setToolDirection(1)
      setActiveToolIndex(prev => (prev === TOOLS.length - 1 ? 0 : prev + 1))
    }, 10000)
    return () => clearTimeout(timer)
  }, [activeToolIndex, isToolsHovered])

  // 10s Auto-Advance with timer reset on interaction (depends on activeVideoIndex or active inline playing or hovering)
  useEffect(() => {
    if (!videos || videos.length === 0 || activeVideo !== null || inlineIsPlaying || isHovered) return

    const timer = setTimeout(() => {
       setVideoDirection(1)
       setActiveVideoIndex((prev) => (prev === videos.length - 1 ? 0 : prev + 1))
    }, 10000)

    return () => clearTimeout(timer)
  }, [videos, activeVideo, activeVideoIndex, inlineIsPlaying, isHovered])

  return (
    <div className="space-y-8">

      {/* Hero */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative mx-6 overflow-hidden rounded-3xl bg-gradient-to-br from-[#1a1328] via-[#201734] to-[#1a1328] border border-slate-700/50 p-8 md:p-12"
      >
        <div
          className="absolute inset-0 opacity-30"
          style={{
            backgroundImage: `linear-gradient(rgba(168,85,247,0.08) 1px, transparent 1px),
                              linear-gradient(90deg, rgba(168,85,247,0.08) 1px, transparent 1px)`,
            backgroundSize: '40px 40px',
          }}
        />
        <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-purple-500/10 blur-3xl" />
        <div className="absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-purple-500/5 blur-3xl" />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div>
            <h1 className="font-display font-bold text-4xl md:text-5xl text-white mb-3 leading-tight">
              Roller<span className="text-purple-400">Toolkit</span>
            </h1>
            <p className="text-slate-400 text-lg max-w-xl leading-relaxed">
              Your all-in-one suite for optimizing your RollerCoin mining empire.
              Calculate earnings, plan your room, and find any miner.
            </p>
          </div>
        </div>
      </motion.div>

      {/* Tools */}
      <div>
        <div className="mb-4 flex items-center justify-between px-6">
          <h2 className="font-display font-bold text-xl text-white">Tools</h2>
          <span className="text-sm text-slate-500 xl:hidden">Tool {activeToolIndex + 1} of {TOOLS.length}</span>
        </div>
        <div
          onMouseEnter={() => setIsToolsHovered(true)}
          onMouseLeave={() => setIsToolsHovered(false)}
          className="relative flex items-center group/tools"
        >
          <button
            onClick={prevTool}
            className="absolute left-1 z-10 p-2.5 rounded-full bg-[#1a1328]/90 hover:bg-[#251b38] border border-slate-700 text-slate-400 hover:text-white transition-all shadow-lg backdrop-blur-md opacity-100 md:opacity-0 md:group-hover/tools:opacity-100"
            aria-label="Previous tool"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <div className="w-full min-w-0 overflow-hidden px-6 py-1">
            <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
              <AnimatePresence initial={false} mode="popLayout" custom={toolDirection}>
                {getVisibleTools(visibleToolCount).map(tool => (
                  <motion.div
                    key={tool.id}
                    layout="position"
                    custom={toolDirection}
                    variants={carouselCardSlide}
                    initial="enter"
                    animate="center"
                    exit="exit"
                    transition={{
                      x: { duration: 0.7, ease: 'easeInOut' },
                      layout: { duration: 0.7, ease: 'easeInOut' },
                    }}
                    className="h-full w-full"
                  >
                    <Card
                      hover
                      className={`h-full cursor-pointer border ${tool.border} ${tool.glow} transition-all duration-300`}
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
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </div>
          <button
            onClick={nextTool}
            className="absolute right-1 z-10 p-2.5 rounded-full bg-[#1a1328]/90 hover:bg-[#251b38] border border-slate-700 text-slate-400 hover:text-white transition-all shadow-lg backdrop-blur-md opacity-100 md:opacity-0 md:group-hover/tools:opacity-100"
            aria-label="Next tool"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-2 flex justify-center gap-1.5">
          {TOOLS.map((tool, idx) => (
            <button
              key={tool.id}
              onClick={() => {
                setToolDirection(idx >= activeToolIndex ? 1 : -1)
                setActiveToolIndex(idx)
              }}
              className={`h-2 rounded-full transition-all duration-300 ${
                activeToolIndex === idx ? 'w-6 bg-purple-500' : 'w-2 bg-slate-700 hover:bg-slate-600'
              }`}
              aria-label={`Go to tool ${idx + 1}: ${tool.label}`}
              aria-current={activeToolIndex === idx ? 'true' : undefined}
            />
          ))}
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
          <div className="text-center py-12 rounded-2xl bg-[#1a1328]/30 border border-slate-800">
            <p role="alert" className="break-words text-slate-400 text-sm">Couldn't load video guides: {videosError}</p>
            <button onClick={refetchVideos} className="mt-2 text-sm font-medium text-purple-400 hover:text-purple-300">
              Try again
            </button>
          </div>
        ) : videos.length === 0 ? (
          <div className="text-center py-12 text-slate-500 rounded-2xl bg-[#1a1328]/30 border border-slate-800">
            No video guides available
          </div>
        ) : (
          <div
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            className="relative flex items-center group/videos"
          >
            {/* Left controller */}
            <button
              onClick={prevVideo}
              className="absolute left-1 z-10 p-2.5 rounded-full bg-[#1a1328]/90 hover:bg-[#251b38] border border-slate-700 text-slate-400 hover:text-white transition-all shadow-lg backdrop-blur-md opacity-100 md:opacity-0 md:group-hover/videos:opacity-100"
              aria-label="Previous video"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            {/* Video content */}
            <div className="w-full min-w-0 overflow-hidden px-6 py-1">
              <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <AnimatePresence initial={false} mode="popLayout" custom={videoDirection}>
                  {getVisibleVideos(visibleVideoCount).map(video => (
                    <motion.div
                      key={video.id}
                      layout="position"
                      custom={videoDirection}
                      variants={carouselCardSlide}
                      initial="enter"
                      animate="center"
                      exit="exit"
                      transition={{
                        x: { duration: 0.7, ease: 'easeInOut' },
                        layout: { duration: 0.7, ease: 'easeInOut' },
                      }}
                      className="w-full"
                    >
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
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>

            {/* Right controller */}
            <button
              onClick={nextVideo}
              className="absolute right-1 z-10 p-2.5 rounded-full bg-[#1a1328]/90 hover:bg-[#251b38] border border-slate-700 text-slate-400 hover:text-white transition-all shadow-lg backdrop-blur-md opacity-100 md:opacity-0 md:group-hover/videos:opacity-100"
              aria-label="Next video"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Video Dots */}
        {!videosLoading && videos && videos.length > 0 && (
          <div className="flex justify-center gap-1.5 mt-2">
            {videos.map((_, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setVideoDirection(idx >= activeVideoIndex ? 1 : -1)
                  setActiveVideoIndex(idx)
                }}
                className={`h-2 rounded-full transition-all duration-300 ${
                  activeVideoIndex === idx ? 'w-6 bg-red-500' : 'w-2 bg-slate-700 hover:bg-slate-600'
                }`}
                aria-label={`Go to video ${idx + 1}`}
              />
            ))}
          </div>
        )}
      </div>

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
