import React, { useState, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Search,
  Upload,
  X,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Filter,
  Grid,
  List
} from 'lucide-react'
import { Card }       from '../../components/ui/Card'
import { Button }     from '../../components/ui/Button'
import { Badge, RarityBadge } from '../../components/ui/Badge'
import { Spinner }    from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { useMiners }  from '../../hooks/useMiners'
import { RC } from '../../lib/utils'
import type { Miner } from '../../types'

const RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'unreal', 'legacy'] as const

// ── Miner card ────────────────────────────────
function MinerCard({
  miner,
  view,
}: {
  miner: Miner
  view:  'grid' | 'list'
}) {
  const [expanded, setExpanded] = useState(false)
  const [imgError, setImgError] = useState(false)

  const availableRarities = RARITY_KEYS.filter(r => miner[r].power != null)
  const defaultRarity     = availableRarities[0] ?? 'common'
  const [selectedRarity, setSelectedRarity] = useState(defaultRarity)
  const rarityData = miner[selectedRarity]

  if (view === 'list') {
    return (
      <motion.div
        layout
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[#1a1328] border border-slate-700/50 rounded-xl hover:border-slate-600 transition-all duration-200"
      >
        <div className="flex items-center gap-4 p-4">
          {/* Image */}
          <div className="h-14 w-14 rounded-xl bg-slate-800 flex items-center justify-center shrink-0 overflow-hidden border border-slate-700/50">
            {!imgError ? (
              <img
                src={RC.minerImage(miner.id)}
                alt={miner.name}
                className="h-12 w-12 object-contain"
                onError={() => setImgError(true)}
              />
            ) : (
              <span className="text-2xl">⛏️</span>
            )}
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-display font-semibold text-white">{miner.name}</h3>
              <Badge variant="default" size="sm">{miner.cell} cell{miner.cell > 1 ? 's' : ''}</Badge>
              {miner.set_id && <Badge variant="orange" size="sm">{miner.set_id}</Badge>}
              {!miner.sellable && <Badge variant="warning" size="sm">Not Sellable</Badge>}
            </div>
            <div className="flex flex-wrap gap-1 mt-1">
              {availableRarities.map(r => (
                <RarityBadge key={r} rarity={r} size="sm" />
              ))}
            </div>
          </div>

          {/* Stats */}
          {rarityData.power != null && (
            <div className="text-right shrink-0 hidden sm:block">
              <p className="text-sm font-mono text-white">{rarityData.power.toLocaleString()} Gh/s</p>
              {rarityData.bonus != null && rarityData.bonus > 0 && (
                <p className="text-xs text-purple-400">+{rarityData.bonus}% bonus</p>
              )}
            </div>
          )}

          {/* Market link */}
          {rarityData.market_id && (
            <a
              href={RC.minerMarket(rarityData.market_id)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={e => e.stopPropagation()}
              className="text-slate-400 hover:text-purple-400 transition-colors shrink-0"
            >
              <ExternalLink className="h-4 w-4" />
            </a>
          )}

          {/* Expand */}
          <button
            onClick={() => setExpanded(e => !e)}
            className="text-slate-400 hover:text-white transition-colors shrink-0"
          >
            {expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>

        {/* Expanded rarity table */}
        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-slate-700/50"
            >
              <div className="p-4">
                <RarityTable miner={miner} availableRarities={availableRarities} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    )
  }

  // Grid view
  return (
    <motion.div
      layout
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      className="bg-[#1a1328] border border-slate-700/50 rounded-xl hover:border-slate-600 transition-all duration-200 flex flex-col"
    >
      {/* Image area */}
      <div className="relative p-4 flex items-center justify-center h-32 bg-slate-800/30 rounded-t-xl border-b border-slate-700/50">
        {!imgError ? (
          <img
            src={RC.minerImage(miner.id)}
            alt={miner.name}
            className="h-24 w-24 object-contain"
            onError={() => setImgError(true)}
          />
        ) : (
          <span className="text-4xl">⛏️</span>
        )}
        <div className="absolute top-2 right-2">
          <Badge variant="default" size="sm">{miner.cell}C</Badge>
        </div>
        {!miner.sellable && (
          <div className="absolute top-2 left-2">
            <Badge variant="warning" size="sm">NS</Badge>
          </div>
        )}
      </div>

      {/* Info */}
      <div className="p-3 flex-1 flex flex-col gap-2">
        <div>
          <h3 className="font-display font-semibold text-white text-sm truncate">{miner.name}</h3>
          {miner.set_id && (
            <p className="text-xs text-purple-400 truncate">{miner.set_id}</p>
          )}
        </div>

        {/* Rarity selector */}
        <div className="flex flex-wrap gap-1">
          {availableRarities.map(r => (
            <button
              key={r}
              onClick={() => setSelectedRarity(r)}
              className={`text-[10px] px-1.5 py-0.5 rounded border transition-all ${
                selectedRarity === r
                  ? 'bg-purple-500/20 border-purple-500/40 text-purple-400'
                  : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
              }`}
            >
              {r.charAt(0).toUpperCase() + r.slice(1, 3)}
            </button>
          ))}
        </div>

        {/* Stats */}
        {rarityData.power != null && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Power</span>
            <span className="text-xs font-mono text-white">{rarityData.power.toLocaleString()}</span>
          </div>
        )}
        {rarityData.bonus != null && rarityData.bonus > 0 && (
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400">Bonus</span>
            <span className="text-xs font-mono text-purple-400">+{rarityData.bonus}%</span>
          </div>
        )}

        {/* Market link */}
        {rarityData.market_id && (
          <a
            href={RC.minerMarket(rarityData.market_id)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 text-xs text-slate-400 hover:text-purple-400 transition-colors mt-auto"
          >
            <ExternalLink className="h-3 w-3" />
            Marketplace
          </a>
        )}

        {/* Expand */}
        <button
          onClick={() => setExpanded(e => !e)}
          className="flex items-center gap-1 text-xs text-slate-500 hover:text-white transition-colors"
        >
          {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          {expanded ? 'Hide' : 'All Rarities'}
        </button>

        <AnimatePresence>
          {expanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-slate-700/50 pt-2"
            >
              <RarityTable miner={miner} availableRarities={availableRarities} compact />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}

// ── Rarity table ──────────────────────────────
function RarityTable({
  miner,
  availableRarities,
  compact = false,
}: {
  miner:             Miner
  availableRarities: readonly string[]
  compact?:          boolean
}) {
  return (
    <table className="w-full text-xs">
      <thead>
        <tr className="text-slate-500 border-b border-slate-700/50">
          <th className="text-left pb-1">Rarity</th>
          <th className="text-right pb-1">Power</th>
          <th className="text-right pb-1">Bonus</th>
          <th className="text-right pb-1">Market</th>
        </tr>
      </thead>
      <tbody>
        {availableRarities.map(r => {
          const data = miner[r as keyof Miner] as any
          if (!data || data.power == null) return null
          return (
            <tr key={r} className="border-b border-slate-700/20">
              <td className="py-1">
                <RarityBadge rarity={r} size="sm" />
              </td>
              <td className="py-1 text-right font-mono text-slate-300">
                {data.power?.toLocaleString()}
              </td>
              <td className="py-1 text-right font-mono text-purple-400">
                {data.bonus != null && data.bonus > 0 ? `+${data.bonus}%` : '—'}
              </td>
              <td className="py-1 text-right">
                {data.market_id ? (
                  <a
                    href={RC.minerMarket(data.market_id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-400 hover:text-purple-400"
                  >
                    <ExternalLink className="h-3 w-3 inline" />
                  </a>
                ) : '—'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

// ── AI identify panel ─────────────────────────
function AIIdentifyPanel({
  miners,
  onFound,
}: {
  miners:  Miner[]
  onFound: (miner: Miner) => void
}) {
  const [image,    setImage]    = useState<string | null>(null)
  const [loading,  setLoading]  = useState(false)
  const [result,   setResult]   = useState<string | null>(null)
  const [error,    setError]    = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleFile = (file: File) => {
    const reader = new FileReader()
    reader.onload = e => setImage(e.target?.result as string)
    reader.readAsDataURL(file)
    setResult(null)
    setError(null)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    const file = e.dataTransfer.files[0]
    if (file && file.type.startsWith('image/')) handleFile(file)
  }

  const handleIdentify = async () => {
    if (!image) return
    setLoading(true)
    setResult(null)
    setError(null)

    try {
      const [header, base64] = image.split(',')
      const mimeType = header.match(/^data:(.*?);/)?.[1] ?? 'image/jpeg'
      const minerList = miners.map(m => m.name).join(', ')

      const res = await fetch('/api/ai/identify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: base64, minerList, mimeType }),
      })

      const text = await res.text()
      let data: any = {}
      try {
        data = JSON.parse(text)
      } catch {
        throw new Error(`Server returned status ${res.status}: ${text.substring(0, 150) || 'Empty body'}`)
      }
      if (!res.ok) throw new Error(data.error ?? 'Identification failed')

      const identified = data.name as string
      setResult(identified)

      // Find and highlight the miner
      const found = miners.find(m =>
        m.name.toLowerCase().includes(identified.toLowerCase()) ||
        identified.toLowerCase().includes(m.name.toLowerCase())
      )
      if (found) onFound(found)
    } catch (err: any) {
      setError(err.message ?? 'Failed to identify miner')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Card className="border-purple-500/20 bg-purple-900/5">
      <div className="flex items-center gap-2 mb-4">
        <Sparkles className="h-5 w-5 text-purple-400" />
        <h3 className="font-display font-semibold text-white">AI Miner Identification</h3>
        <Badge variant="info" size="sm">Gemini AI</Badge>
      </div>

      <div
        onDrop={handleDrop}
        onDragOver={e => e.preventDefault()}
        className={`relative border-2 border-dashed rounded-xl p-6 text-center transition-all duration-200 ${
          image
            ? 'border-purple-500/40 bg-purple-900/10'
            : 'border-slate-700 hover:border-slate-600 bg-slate-800/30'
        }`}
      >
        {image ? (
          <div className="flex flex-col items-center gap-3">
            <img src={image} alt="Upload" className="h-32 object-contain rounded-lg" />
            <button
              onClick={() => { setImage(null); setResult(null) }}
              className="text-xs text-slate-400 hover:text-red-400 transition-colors flex items-center gap-1"
            >
              <X className="h-3 w-3" /> Remove
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <Upload className="h-8 w-8 text-slate-500" />
            <p className="text-sm text-slate-400">Drop a screenshot here or</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => fileRef.current?.click()}
            >
              Browse File
            </Button>
          </div>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={e => {
            const file = e.target.files?.[0]
            if (file) handleFile(file)
          }}
        />
      </div>

      {image && (
        <Button
          className="w-full mt-3"
          onClick={handleIdentify}
          loading={loading}
          icon={<Sparkles className="h-4 w-4" />}
        >
          {loading ? 'Identifying...' : 'Identify Miner'}
        </Button>
      )}

      {result && (
        <motion.div
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-3 px-4 py-3 rounded-xl bg-green-900/20 border border-green-700/30"
        >
          <p className="text-sm text-green-400 font-medium">Identified: {result}</p>
          <p className="text-xs text-slate-400 mt-0.5">Scroll down to see the highlighted miner</p>
        </motion.div>
      )}

      {error && (
        <div className="mt-3 px-4 py-3 rounded-xl bg-red-900/20 border border-red-700/30">
          <p className="text-sm text-red-400">{error}</p>
        </div>
      )}
    </Card>
  )
}

// ── Main page ─────────────────────────────────
export default function MinerSearch() {
  const { miners, loading, error, refetch } = useMiners()

  const [query,        setQuery]        = useState('')
  const [filterCells,  setFilterCells]  = useState<number | null>(null)
  const [filterSet,    setFilterSet]    = useState<string>('')
  const [filterRarity, setFilterRarity] = useState<string>('')
  const [showFilters,  setShowFilters]  = useState(false)
  const [showAI,       setShowAI]       = useState(false)
  const [view,         setView]         = useState<'grid' | 'list'>('grid')
  const [highlightId,  setHighlightId]  = useState<string | null>(null)
  const highlightRef = useRef<HTMLDivElement>(null)

  // Unique sets for filter
  const allSets = [...new Set(miners.filter(m => m.set_id).map(m => m.set_id!))]

  const filtered = miners.filter(miner => {
    const q = query.toLowerCase()
    const matchSearch = !q ||
      miner.name.toLowerCase().includes(q) ||
      miner.description.toLowerCase().includes(q) ||
      (miner.tags ?? []).some(t => t.toLowerCase().includes(q))
    const matchCells  = filterCells  == null || miner.cell  === filterCells
    const matchSet    = !filterSet   || miner.set_id === filterSet
    const matchRarity = !filterRarity || miner[filterRarity as keyof Miner] != null
    return matchSearch && matchCells && matchSet && matchRarity
  })

  const handleFound = useCallback((miner: Miner) => {
    setHighlightId(miner.id)
    setQuery(miner.name)
    setTimeout(() => {
      highlightRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 300)
  }, [])

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <Spinner size="xl" label="Loading miner database..." />
      </div>
    )
  }

  if (error) {
    return (
      <ErrorState title="Could not load the miner database" message={error} onRetry={refetch} />
    )
  }

  return (
    <div className="space-y-6">

      {/* Search bar */}
      <Card>
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search input */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search miners by name, description, or tags..."
              className="w-full bg-[#0f0b17] border border-slate-700 rounded-xl text-sm text-white pl-10 pr-4 py-2.5 focus:outline-none focus:border-green-500 focus:ring-2 focus:ring-green-500/20 placeholder:text-slate-500"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Controls */}
          <div className="flex gap-2 shrink-0">
            <Button
              variant={showFilters ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setShowFilters(s => !s)}
              icon={<Filter className="h-4 w-4" />}
            >
              Filters
            </Button>
            <Button
              variant={showAI ? 'secondary' : 'ghost'}
              size="sm"
              onClick={() => setShowAI(s => !s)}
              icon={<Sparkles className="h-4 w-4" />}
            >
              AI Identify
            </Button>
            <div className="flex border border-slate-700 rounded-xl overflow-hidden">
              <button
                onClick={() => setView('grid')}
                className={`px-3 py-2 transition-colors ${view === 'grid' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                <Grid className="h-4 w-4" />
              </button>
              <button
                onClick={() => setView('list')}
                className={`px-3 py-2 transition-colors ${view === 'list' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'}`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Filters */}
        <AnimatePresence>
          {showFilters && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="flex flex-wrap gap-3 mt-4 pt-4 border-t border-slate-700/50">
                {/* Cells filter */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Cells:</span>
                  {[null, 1, 2].map(c => (
                    <button
                      key={String(c)}
                      onClick={() => setFilterCells(c)}
                      className={`px-3 py-1 rounded-lg text-xs border transition-all ${
                        filterCells === c
                          ? 'bg-green-500/15 border-green-500/30 text-green-400'
                          : 'bg-transparent border-slate-700 text-slate-400 hover:text-white'
                      }`}
                    >
                      {c == null ? 'All' : `${c} Cell`}
                    </button>
                  ))}
                </div>

                {/* Set filter */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-400">Set:</span>
                  <select
                    value={filterSet}
                    onChange={e => setFilterSet(e.target.value)}
                    className="bg-[#0f0b17] border border-slate-700 rounded-lg text-xs text-white px-2 py-1 focus:outline-none focus:border-green-500"
                  >
                    <option value="">All Sets</option>
                    {allSets.map(s => (
                      <option key={s} value={s} className="bg-[#1a1328]">{s}</option>
                    ))}
                  </select>
                </div>

                {/* Clear filters */}
                {(filterCells != null || filterSet || filterRarity) && (
                  <button
                    onClick={() => { setFilterCells(null); setFilterSet(''); setFilterRarity('') }}
                    className="text-xs text-red-400 hover:text-red-300 transition-colors flex items-center gap-1"
                  >
                    <X className="h-3 w-3" /> Clear filters
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {/* AI panel */}
      <AnimatePresence>
        {showAI && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
          >
            <AIIdentifyPanel miners={miners} onFound={handleFound} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Results count */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-400">
          Showing <span className="text-white font-medium">{filtered.length}</span> of{' '}
          <span className="text-white font-medium">{miners.length}</span> miners
        </p>
        {highlightId && (
          <button
            onClick={() => setHighlightId(null)}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
          >
            <X className="h-3 w-3" /> Clear highlight
          </button>
        )}
      </div>

      {/* Miners grid/list */}
      <div ref={highlightRef}>
        {filtered.length === 0 ? (
          <Card>
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <Search className="h-12 w-12 text-slate-600" />
              <p className="text-slate-400">No miners found matching your search.</p>
              <Button variant="ghost" size="sm" onClick={() => { setQuery(''); setFilterCells(null); setFilterSet('') }}>
                Clear search
              </Button>
            </div>
          </Card>
        ) : (
          <div className={
            view === 'grid'
              ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4'
              : 'flex flex-col gap-3'
          }>
            {filtered.map(miner => (
              <div
                key={miner.id}
                className={highlightId === miner.id ? 'ring-2 ring-purple-500 rounded-xl' : ''}
              >
                <MinerCard miner={miner} view={view} />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}