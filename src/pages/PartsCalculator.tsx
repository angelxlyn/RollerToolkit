import React, { useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Wrench, TrendingDown, TrendingUp, RefreshCw,
  Info, ChevronDown, ChevronUp, Clipboard,
  Plus, Minus, ArrowRight, Sparkles, Check
} from 'lucide-react'
import { Card }   from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Badge }  from '../components/ui/Badge'
import { supabase } from '../lib/supabase'
import {
  LS_KEYS,
  PART_TYPES,
  RARITIES,
  PART_LABELS,
  RARITY_LABELS,
  RARITY_COLORS,
  RARITY_BGS,
  CONVERTERS,
  FORGE_DISCOUNTS,
  DEFAULT_PRICES
} from '../constants'
import type { PartType, PartRarity, PartPrices } from '../types'

interface StartingPointAnalysisResult {
  startingRarity: PartRarity
  partsNeed: number
  partsCost: number
  mergeFee: number
  totalCost: number
  savings: number
  directBuyTotalCost: number
}

interface CraftStep {
  fromRarity: PartRarity
  toRarity: PartRarity
  inputQty: number
  outputQty: number
  baseMergeFee: number
  discountedMergeFee: number
  totalStepFee: number
}

// ── Bulk Paste Parser ─────────────────────────
function parseBulkPaste(text: string): Partial<PartPrices> {
  const result: Partial<PartPrices> = {}
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)

  let isMultiLineFormat = false
  for (const line of lines) {
    if (
      line.toLowerCase() === 'product' ||
      line.toLowerCase().startsWith('quantity:') ||
      line.toLowerCase() === 'from'
    ) {
      isMultiLineFormat = true
      break
    }
  }

  if (isMultiLineFormat) {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      for (const part of PART_TYPES) {
        for (const rarity of RARITIES) {
          const label = `${RARITY_LABELS[rarity]} ${PART_LABELS[part]}`
          if (line.toLowerCase() === label.toLowerCase()) {
            for (let j = i + 1; j < Math.min(lines.length, i + 8); j++) {
              const subLine = lines[j]
              if (subLine.toLowerCase() === 'product') {
                break
              }
              if (subLine.toLowerCase().includes('quantity')) {
                continue
              }
              const priceMatch = subLine.match(/(\d[\d,.]*)\s*(?:RLT)?/i)
              if (priceMatch) {
                const parsedVal = parseFloat(priceMatch[1].replace(/,/g, ''))
                if (!isNaN(parsedVal) && parsedVal > 0) {
                  if (!result[part]) {
                    result[part] = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }
                  }
                  result[part]![rarity] = parsedVal
                  break
                }
              }
            }
          }
        }
      }
    }
  }

  // Fallback to line regex
  for (const line of lines) {
    for (const part of PART_TYPES) {
      for (const rarity of RARITIES) {
        const label  = `${RARITY_LABELS[rarity]} ${PART_LABELS[part]}`
        const regex  = new RegExp(`${label}[^\\d]*(\\d[\\d,.]*)`, 'i')
        const match  = line.match(regex)
        if (match) {
          const price = parseFloat(match[1].replace(/,/g, ''))
          if (!isNaN(price)) {
            if (!result[part]) {
              result[part] = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 }
            }
            if (result[part]![rarity] === undefined || result[part]![rarity] === 0) {
              result[part]![rarity] = price
            }
          }
        }
      }
    }
  }
  return result
}

export default function PartsCalculator() {
  const [prices,       setPrices]       = useState<PartPrices>(DEFAULT_PRICES)
  const [selectedPart, setSelectedPart] = useState<PartType>('fan')
  const [showPaste,    setShowPaste]    = useState(false)
  const [pasteText,    setPasteText]    = useState('')
  const [pasteError,   setPasteError]   = useState('')
  const [dbLoaded,     setDbLoaded]     = useState(false)
  const [forgeLevel,   setForgeLevel]   = useState<number>(1)
  const [targetRarity, setTargetRarity] = useState<Exclude<PartRarity, 'common'>>('legendary')
  const [targetQty,    setTargetQty]    = useState<number>(1)
  const [activePathway, setActivePathway] = useState<PartRarity | null>(null)

  // Load prices and configs
  useEffect(() => {
    supabase.from('parts_prices').select('data').single().then(({ data }) => {
      if (data?.data) {
        const saved = localStorage.getItem(LS_KEYS.PARTS_PRICES)
        if (saved) {
          try { setPrices(JSON.parse(saved)) } catch { setPrices(data.data) }
        } else {
          setPrices(data.data)
        }
      }
      setDbLoaded(true)
    })

    const savedForge = localStorage.getItem('roller_forge_level')
    if (savedForge) {
      const parsed = parseInt(savedForge)
      if (parsed >= 1 && parsed <= 5) setForgeLevel(parsed)
    }

    const savedTarget = localStorage.getItem('roller_parts_target_rarity')
    if (savedTarget && ['uncommon', 'rare', 'epic', 'legendary'].includes(savedTarget)) {
      setTargetRarity(savedTarget as Exclude<PartRarity, 'common'>)
    }

    const savedQty = localStorage.getItem('roller_parts_target_qty')
    if (savedQty) {
      const parsed = parseInt(savedQty)
      if (parsed >= 1) setTargetQty(parsed)
    }
  }, [])

  // Sync back to local storage
  useEffect(() => {
    if (dbLoaded) {
      localStorage.setItem(LS_KEYS.PARTS_PRICES, JSON.stringify(prices))
    }
  }, [prices, dbLoaded])

  const handlePriceChange = (rarity: PartRarity, value: string) => {
    const num = parseFloat(value)
    setPrices(prev => ({
      ...prev,
      [selectedPart]: { ...prev[selectedPart], [rarity]: isNaN(num) || num < 0 ? 0 : num },
    }))
  }

  const handlePaste = () => {
    setPasteError('')
    const parsed = parseBulkPaste(pasteText)
    if (Object.keys(parsed).length === 0) {
      setPasteError('No prices detected. Verify layout format matching the Marketplace style.')
      return
    }
    setPrices(prev => {
      const next = { ...prev }
      for (const part of PART_TYPES) {
        if (parsed[part]) {
          next[part] = { ...prev[part], ...parsed[part] }
        }
      }
      return next
    })
    setPasteText('')
    setShowPaste(false)
  }

  const handleReset = () => {
    setPrices(DEFAULT_PRICES)
    localStorage.removeItem(LS_KEYS.PARTS_PRICES)
  }

  const handleForgeLevelChange = (level: number) => {
    setForgeLevel(level)
    localStorage.setItem('roller_forge_level', level.toString())
  }

  const handleTargetRarityChange = (r: Exclude<PartRarity, 'common'>) => {
    setTargetRarity(r)
    localStorage.setItem('roller_parts_target_rarity', r)
  }

  const handleTargetQtyChange = (qty: number) => {
    setTargetQty(qty)
    localStorage.setItem('roller_parts_target_qty', qty.toString())
  }

  // Check if marketplace prices are completely missing to display warning banner
  const arePricesMissing = Object.values(prices[selectedPart]).every(p => p === 0)

  // Comprehensive pathway calculator applying forge discount to BOTH parts and merge fees
  const computePathwayAnalysis = (part: PartType, startRarity: PartRarity): StartingPointAnalysisResult => {
    const discount = FORGE_DISCOUNTS[forgeLevel] ?? 0

    // Calculates part counts recursively, with step-by-step merge fee discount
    function walkPath(currentRarity: PartRarity, currentQty: number): { partsNeed: number; mergeFee: number } {
      if (currentRarity === startRarity) {
        return { partsNeed: currentQty, mergeFee: 0 }
      }
      const idx = RARITIES.indexOf(currentRarity)
      if (idx <= 0) {
        return { partsNeed: currentQty, mergeFee: 0 }
      }

      const prevRarity = RARITIES[idx - 1]
      const converter = CONVERTERS[part][currentRarity as Exclude<PartRarity, 'common'>]
      
      // Part counts are rounded off when forge discount is applied
      const requiredPrevQty = Math.round(currentQty * converter.requiredParts * (1 - discount))
      
      const prevResult = walkPath(prevRarity, requiredPrevQty)
      
      // Forge discount applies to BOTH parts quantity and merge fee per craft step
      const stepMergeFee = currentQty * converter.mergeFee * (1 - discount)

      return {
        partsNeed: prevResult.partsNeed,
        mergeFee: prevResult.mergeFee + stepMergeFee
      }
    }

    const path = walkPath(targetRarity, targetQty)
    const priceOfStarting = prices[part][startRarity] || 0
    const partsCost = path.partsNeed * priceOfStarting
    const totalCost = partsCost + path.mergeFee
    const targetPrice = prices[part][targetRarity] || 0
    const directBuyTotalCost = targetQty * targetPrice
    const savings = directBuyTotalCost - totalCost

    return {
      startingRarity: startRarity,
      partsNeed: path.partsNeed,
      partsCost,
      mergeFee: path.mergeFee,
      totalCost,
      savings: isNaN(savings) ? 0 : savings,
      directBuyTotalCost
    }
  }

  // Pre-calculate pathways for selection block
  const startingRarities = RARITIES.slice(0, RARITIES.indexOf(targetRarity) + 1).reverse()
  const pathsAnalysis = startingRarities.map(r => computePathwayAnalysis(selectedPart, r))

  // Core craft paths excluding target direct buy
  const craftPaths = pathsAnalysis.filter(p => p.startingRarity !== targetRarity)
  const bestCraftChoice = craftPaths.length > 0 && craftPaths.some(p => p.savings > 0)
    ? craftPaths.reduce((best, curr) => (curr.savings > best.savings && curr.totalCost > 0 ? curr : best), craftPaths.filter(p => p.savings > 0)[0] || craftPaths[0])
    : null

  const validPaths = pathsAnalysis.filter(p => p.totalCost > 0)
  const minTotalCost = validPaths.length > 0 ? Math.min(...validPaths.map(p => p.totalCost)) : 0

  // Automatically select the best pathway as the open workflow guide
  useEffect(() => {
    if (bestCraftChoice && bestCraftChoice.savings > 0) {
      setActivePathway(bestCraftChoice.startingRarity)
    } else {
      const alternatives = startingRarities.filter(r => r !== targetRarity)
      if (alternatives.length > 0) {
        setActivePathway(alternatives[0])
      } else {
        setActivePathway(null)
      }
    }
  }, [selectedPart, targetRarity, targetQty, forgeLevel])

  // Get progressive assembly recipe steps from start rarity up to target
  const getRecipeSteps = (part: PartType, startRarity: PartRarity): CraftStep[] => {
    if (startRarity === targetRarity) return []
    const discount = FORGE_DISCOUNTS[forgeLevel] ?? 0
    const steps: CraftStep[] = []

    const startIdx = RARITIES.indexOf(startRarity)
    const targetIdx = RARITIES.indexOf(targetRarity)

    // Pre-calculate required quantities at each node going backward
    const quantities = {} as Record<PartRarity, number>
    quantities[targetRarity] = targetQty

    for (let i = targetIdx; i > startIdx; i--) {
      const parentRarity = RARITIES[i]
      const childRarity = RARITIES[i - 1]
      const parentQty = quantities[parentRarity]
      const converter = CONVERTERS[part][parentRarity as Exclude<PartRarity, 'common'>]
      quantities[childRarity] = Math.round(parentQty * converter.requiredParts * (1 - discount))
    }

    // Compose forwards steps
    for (let i = startIdx; i < targetIdx; i++) {
      const childRarity = RARITIES[i]
      const parentRarity = RARITIES[i+1]
      const parentQty = quantities[parentRarity]
      const converter = CONVERTERS[part][parentRarity as Exclude<PartRarity, 'common'>]

      steps.push({
        fromRarity: childRarity,
        toRarity: parentRarity,
        inputQty: quantities[childRarity],
        outputQty: parentQty,
        baseMergeFee: converter.mergeFee,
        discountedMergeFee: converter.mergeFee * (1 - discount),
        totalStepFee: parentQty * converter.mergeFee * (1 - discount)
      })
    }

    return steps
  }

  // Quick alternative highlights for sidebar preview summaries
  const getAlternativeStats = (part: PartType) => {
    const rIdx = RARITIES.indexOf(targetRarity)
    if (rIdx <= 0) return { action: 'Direct Buy', cost: 0, savings: 0 }

    const belowRarities = RARITIES.slice(0, rIdx)
    let bestSavings = -Infinity
    let bestCost = 0
    let bestStart: PartRarity | null = null

    belowRarities.forEach(r => {
      const path = computePathwayAnalysis(part, r)
      if (path.savings > bestSavings) {
        bestSavings = path.savings
        bestCost = path.totalCost
        bestStart = r
      }
    })

    const targetPrice = prices[part][targetRarity] || 0
    const directCost = targetQty * targetPrice

    if (bestSavings > 0 && bestStart) {
      return { action: `Craft (from ${RARITY_LABELS[bestStart]})`, cost: bestCost, savings: bestSavings }
    } else {
      return { action: 'Direct Buy', cost: directCost, savings: 0 }
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto px-1 sm:px-4">

      {/* Modern page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-800">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-400">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white tracking-tight">Parts & Crafting Optimizer</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Calculate the absolute cheapest way to acquire legendary and epic parts under accurate Forge discounting.
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowPaste(s => !s)}
            className="text-slate-300 hover:bg-slate-800 border border-slate-800"
            icon={<Clipboard className="h-4 w-4" />}
          >
            Bulk Paste
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="text-slate-400 hover:text-red-400 border border-slate-800"
            icon={<RefreshCw className="h-4 w-4" />}
          >
            Reset
          </Button>
        </div>
      </div>

      {/* Warning banner when prices are all zero */}
      {arePricesMissing && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 flex gap-3 items-start"
        >
          <Info className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-sm font-semibold text-amber-400">Marketplace Prices Not Configured</h4>
            <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
              Please enter the current marketplace prices for RLT components in the left control panel, or click <span className="text-amber-400 font-medium cursor-pointer underline" onClick={() => setShowPaste(true)}>Bulk Paste</span> on top to import them instantly!
            </p>
          </div>
        </motion.div>
      )}

      {/* Collapse Paste Box */}
      {showPaste && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          className="p-5 rounded-2xl bg-slate-950/90 border border-slate-800/80 shadow-2xl relative overflow-hidden"
        >
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-blue-500/40" />
          <h3 className="text-sm font-bold text-white mb-1 flex items-center gap-1.5">
            <Clipboard className="h-4 w-4 text-blue-400" />
            Bulk Paste Import Space
          </h3>
          <p className="text-xs text-slate-400 mb-3">
            Copy and paste entire table lists or text blocks straight from the Rollercoin Marketplace. The intelligence engine extracts raw parts and values instantly.
          </p>
          <textarea
            value={pasteText}
            onChange={e => setPasteText(e.target.value)}
            placeholder={`Example Marketplace lines:\nUncommon Fan\nPrice: 0.1234 RLT\nQuantity: 15\nOr single line formats: Rare Wire 0.45 RLT`}
            className="w-full bg-slate-900 border border-slate-700/60 rounded-xl text-sm text-slate-100 px-4 py-3 focus:outline-none focus:border-blue-500 resize-none h-32 placeholder:text-slate-600 font-mono"
          />
          {pasteError && <p className="text-xs text-red-400 mt-1.5 font-medium">{pasteError}</p>}
          <div className="flex gap-2 mt-3.5">
            <Button size="sm" onClick={handlePaste} className="bg-blue-600 hover:bg-blue-700 text-white">
              Parse & Update
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setShowPaste(false); setPasteText('') }} className="text-slate-400">
              Clear
            </Button>
          </div>
        </motion.div>
      )}

      {/* Core Responsive Bento Grid Dashboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* Column 1: Config and Prices inputs (40% desktop) */}
        <div className="lg:col-span-5 space-y-6">

          {/* Unified Setup Card */}
          <Card className="bg-[#0b0e14] border-slate-800/60 p-6 space-y-5 rounded-2xl shadow-xl">
            
            {/* Part Type Category Selection */}
            <div className="space-y-2">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">
                1. Select Part Segment
              </span>
              <div className="grid grid-cols-3 gap-2">
                {PART_TYPES.map(part => (
                  <button
                    key={part}
                    type="button"
                    onClick={() => {
                      setSelectedPart(part)
                      const altState = getAlternativeStats(part)
                    }}
                    className={`px-3 py-2.5 rounded-xl text-xs font-semibold uppercase tracking-wider border transition-all ${
                      selectedPart === part
                        ? 'bg-blue-500/10 border-blue-500/40 text-blue-400 shadow-md'
                        : 'bg-[#0e121a]/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    {PART_LABELS[part]}
                  </button>
                ))}
              </div>
            </div>

            {/* Forge Level discounts config */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
                  2. Forge Level Discount
                </span>
                {FORGE_DISCOUNTS[forgeLevel] > 0 && (
                  <span className="text-[10px] font-mono font-bold text-emerald-400 px-1.5 py-0.5 rounded bg-emerald-950/40 border border-emerald-800/30">
                    -{(FORGE_DISCOUNTS[forgeLevel] * 100).toFixed(0)}% OFF BOTH PARTS & MERGES
                  </span>
                )}
              </div>
              <div className="flex bg-[#07090d] p-1 rounded-xl border border-slate-800">
                {[1, 2, 3, 4, 5].map(lvl => {
                  const discountPct = FORGE_DISCOUNTS[lvl] * 100
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => handleForgeLevelChange(lvl)}
                      className={`flex-1 text-center py-2 text-xs font-bold rounded-lg transition-all ${
                        forgeLevel === lvl
                          ? 'bg-blue-500 text-white shadow-md'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Lvl {lvl}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Raw Prices Input Field Bay */}
            <div className="space-y-3 pt-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">
                3. Market Price Inputs ({PART_LABELS[selectedPart]})
              </span>
              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {RARITIES.map(rarity => {
                  const isTarget = rarity === targetRarity
                  return (
                    <div
                      key={rarity}
                      className={`flex items-center justify-between p-2.5 rounded-xl border transition-all ${
                        isTarget
                          ? 'bg-blue-900/10 border-blue-500/30'
                          : 'bg-[#07090d] border-slate-800/80 hover:border-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`w-2.5 h-2.5 rounded-full ${
                          rarity === 'common' ? 'bg-slate-500' :
                          rarity === 'uncommon' ? 'bg-emerald-500' :
                          rarity === 'rare' ? 'bg-blue-500' :
                          rarity === 'epic' ? 'bg-purple-500' : 'bg-amber-500'
                        }`} />
                        <span className={`text-xs font-semibold ${RARITY_COLORS[rarity]}`}>
                          {RARITY_LABELS[rarity]}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 w-28 shrink-0 relative">
                        <input
                          type="number"
                          value={prices[selectedPart][rarity] || ''}
                          onChange={e => handlePriceChange(rarity, e.target.value)}
                          placeholder="0.00"
                          className="w-full text-right bg-slate-950 border border-slate-800 focus:border-blue-500/70 focus:outline-none rounded-lg text-xs font-semibold text-white px-2 py-1.5 pr-8 font-mono"
                        />
                        <span className="text-[9px] absolute right-2 text-slate-500 font-bold uppercase">RLT</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Target Configuration (Rarity & Quantity) */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest block">
                4. Select Target Goal
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400">Target Rarity</label>
                  <div className="relative">
                    <select
                      value={targetRarity}
                      onChange={e => handleTargetRarityChange(e.target.value as any)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 text-xs text-white accent-slate-950 focus:outline-none focus:border-blue-500/70 font-semibold cursor-pointer"
                    >
                      <option value="uncommon">Uncommon</option>
                      <option value="rare">Rare</option>
                      <option value="epic">Epic</option>
                      <option value="legendary">Legendary</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-400">Target Qty</label>
                  <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl overflow-hidden px-1">
                    <button
                      type="button"
                      onClick={() => handleTargetQtyChange(Math.max(1, targetQty - 1))}
                      className="p-1 px-1.5 text-slate-400 hover:text-white"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <input
                      type="number"
                      min="1"
                      value={targetQty}
                      onChange={e => {
                        const val = parseInt(e.target.value)
                        handleTargetQtyChange(isNaN(val) || val < 1 ? 1 : val)
                      }}
                      className="w-full bg-transparent text-center text-xs font-bold text-white focus:outline-none font-mono py-1.5"
                    />
                    <button
                      type="button"
                      onClick={() => handleTargetQtyChange(targetQty + 1)}
                      className="p-1 px-1.5 text-slate-400 hover:text-white"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

          </Card>

          {/* Quick Stats Summary for alternative parts */}
          <div className="grid grid-cols-1 gap-3">
            {PART_TYPES.filter(p => p !== selectedPart).map(p => {
              const alternative = getAlternativeStats(p)
              return (
                <div
                  key={p}
                  onClick={() => setSelectedPart(p)}
                  className="p-3.5 bg-[#0b0e14]/50 border border-slate-800 rounded-xl flex items-center justify-between cursor-pointer hover:bg-[#0b0e14]/90 hover:border-slate-700 transition-all shadow-sm"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-white">{PART_LABELS[p]}</p>
                    <p className="text-[10px] text-slate-400">Recommend to: <span className="font-semibold text-emerald-400">{alternative.action}</span></p>
                  </div>
                  {alternative.savings > 0 ? (
                    <div className="text-right">
                      <p className="text-xs font-bold text-emerald-400 font-mono">+{alternative.savings.toFixed(4)} RLT</p>
                      <p className="text-[9px] text-slate-500 uppercase tracking-wider">est savings</p>
                    </div>
                  ) : (
                    <div className="text-right">
                      <p className="text-xs font-bold text-slate-400 font-mono">{alternative.cost > 0 ? `${alternative.cost.toFixed(2)} RLT` : '—'}</p>
                      <p className="text-[9px] text-slate-500 uppercase tracking-wider">est cost</p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

        </div>

        {/* Column 2: Dashboard Results and Flow breakdown (60% desktop) */}
        <div className="lg:col-span-7 space-y-6">

          {/* Optimization Insight Alert Block */}
          {bestCraftChoice && bestCraftChoice.savings > 0 ? (
            <motion.div
              layoutId="optimization-alert"
              className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/20 shadow-xl relative overflow-hidden"
            >
              <div className="absolute top-0 bottom-0 left-0 w-1.5 bg-emerald-500" />
              <div className="flex gap-3 items-start pl-1">
                <Sparkles className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-emerald-400">Optimization Insight: Crafting saves money!</h4>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    At current marketplace prices, crafting starting from <span className={`font-semibold uppercase ${RARITY_COLORS[bestCraftChoice.startingRarity]}`}>{RARITY_LABELS[bestCraftChoice.startingRarity]}</span> is your cheapest option.
                  </p>
                  <p className="text-xs text-slate-400 mt-0.5">
                    You save <span className="text-emerald-400 font-mono font-bold">+{bestCraftChoice.savings.toFixed(4)} RLT</span> compared to purchasing the final target directly.
                  </p>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              layoutId="optimization-alert"
              className="p-4 rounded-2xl bg-blue-950/20 border border-blue-500/20 shadow-xl relative overflow-hidden"
            >
              <div className="absolute top-0 bottom-0 left-0 w-1.5 bg-blue-500" />
              <div className="flex gap-3 items-start pl-1">
                <Info className="h-5 w-5 text-blue-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-blue-400">Optimization Insight: Buy Directly from Marketplace</h4>
                  <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                    At current prices it is cheaper (or equal) to buy your target <span className={`${RARITY_COLORS[targetRarity]} font-semibold`}>{RARITY_LABELS[targetRarity]}</span> parts directly from the marketplace layout.
                  </p>
                </div>
              </div>
            </motion.div>
          )}

          {/* Clean pathways list (No big blocky cards, just beautiful table lines) */}
          <div className="bg-[#0b0e14] border border-slate-800/60 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">Comparative Rarity Pathways</h3>
                <p className="text-xs text-slate-400 mt-1">
                  Compare total crafting pathways to buy {targetQty}× <span className={`${RARITY_COLORS[targetRarity]} font-semibold`}>{RARITY_LABELS[targetRarity]}</span> {PART_LABELS[selectedPart]} (Buy direct total: {(targetQty * (prices[selectedPart][targetRarity] || 0)).toFixed(4)} RLT)
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              {pathsAnalysis.map(path => {
                const isActive = activePathway === path.startingRarity
                const isCheapest = path.totalCost > 0 && path.totalCost === minTotalCost
                const isTargetDirectBuy = path.startingRarity === targetRarity

                return (
                  <div
                    key={path.startingRarity}
                    onClick={() => {
                      if (!isTargetDirectBuy) {
                        setActivePathway(path.startingRarity)
                      }
                    }}
                    className={`p-3.5 rounded-xl border cursor-pointer select-none transition-all flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                      isActive
                        ? 'bg-blue-950/15 border-blue-500/40 shadow-inner ring-1 ring-blue-500/10'
                        : 'bg-[#07090d]/60 border-slate-800 hover:border-slate-700/60 hover:bg-[#0e121a]/30'
                    } ${isCheapest ? 'ring-1 ring-emerald-500/20' : ''}`}
                  >
                    {/* Left stats */}
                    <div className="flex items-center gap-3">
                      <div className={`w-2.5 h-2.5 rounded-full ${
                        path.startingRarity === 'common' ? 'bg-slate-500' :
                        path.startingRarity === 'uncommon' ? 'bg-emerald-500' :
                        path.startingRarity === 'rare' ? 'bg-blue-500' :
                        path.startingRarity === 'epic' ? 'bg-purple-500' : 'bg-amber-500'
                      }`} />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`text-xs font-bold uppercase tracking-wider leading-none ${RARITY_COLORS[path.startingRarity]}`}>
                            {isTargetDirectBuy ? 'Direct Purchase (Target)' : `Draft from ${RARITY_LABELS[path.startingRarity]}`}
                          </span>
                          {isCheapest && (
                            <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                              Best Path
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          {isTargetDirectBuy ? (
                            <span>Buy {targetQty}× directly from marketplace</span>
                          ) : (
                            <span>Needs <span className="font-mono text-white font-semibold">{path.partsNeed.toLocaleString()}</span>× {RARITY_LABELS[path.startingRarity]} components</span>
                          )}
                        </p>
                      </div>
                    </div>

                    {/* Right costs and savings */}
                    <div className="flex items-center justify-between sm:justify-end gap-6 border-t sm:border-t-0 border-slate-900 pt-2 sm:pt-0 shrink-0">
                      <div className="text-left sm:text-right">
                        <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Total Cost</span>
                        <p className={`text-xs font-bold font-mono ${isCheapest ? 'text-emerald-400' : 'text-slate-300'}`}>
                          {path.totalCost.toFixed(4)} RLT
                        </p>
                      </div>
                      
                      <div className="text-right w-20">
                        <span className="text-[10px] text-slate-500 uppercase tracking-widest font-bold block">Profit/Save</span>
                        {isTargetDirectBuy ? (
                          <span className="text-xs text-slate-500 font-bold">—</span>
                        ) : path.savings > 0 ? (
                          <span className="text-xs text-emerald-400 font-bold font-mono">+{path.savings.toFixed(3)}</span>
                        ) : (
                          <span className="text-xs text-red-400 font-bold font-mono">{path.savings.toFixed(3)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Interactive visual Assembly Workflow of the selected path recipe */}
          <AnimatePresence mode="wait">
            {activePathway && activePathway !== targetRarity && (
              <motion.div
                key={activePathway}
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -15 }}
                className="bg-[#0b0e14] border border-slate-800/60 rounded-2xl p-6 shadow-xl space-y-5 relative overflow-hidden"
              >
                <div className="absolute top-0 left-0 right-0 h-[2px] bg-emerald-500/30" />
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <h3 className="text-xs font-bold text-white uppercase tracking-widest">
                      Step-by-Step Craft Pathway Guide
                    </h3>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">
                    Starts from {RARITY_LABELS[activePathway]} to {RARITY_LABELS[targetRarity]}
                  </span>
                </div>

                {/* Vertical visual flowchart recipe steps */}
                <div className="space-y-4 relative before:absolute before:top-2 before:bottom-2 before:left-[15px] before:w-[1px] before:bg-slate-800/80">
                  
                  {/* Step 0 Buy In */}
                  {(() => {
                    const startPathStats = computePathwayAnalysis(selectedPart, activePathway)
                    return (
                      <div className="flex items-start gap-4 relative">
                        <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center shrink-0 z-10 text-white font-mono text-xs font-semibold">
                          🛒
                        </div>
                        <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800/60 flex-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                          <div className="space-y-0.5">
                            <p className="text-xs font-bold text-white uppercase tracking-wider">Purchase Raw Materials First</p>
                            <p className="text-xs text-slate-400">
                              Buy <span className="font-mono text-white font-bold">{startPathStats.partsNeed.toLocaleString()}</span>× <span className={`${RARITY_COLORS[activePathway]} font-semibold`}>{RARITY_LABELS[activePathway]}</span> {PART_LABELS[selectedPart]} components.
                            </p>
                          </div>
                          <div className="text-left sm:text-right font-mono">
                            <p className="text-xs text-slate-300 font-bold">{(startPathStats.partsCost).toFixed(4)} RLT</p>
                            <p className="text-[9px] text-slate-500 font-sans uppercase">parts cost</p>
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                  {/* Progressive Assembly Steps */}
                  {getRecipeSteps(selectedPart, activePathway).map((step, idx) => {
                    return (
                      <div key={idx} className="flex items-start gap-4 relative">
                        <div className="w-8 h-8 rounded-full bg-blue-950/40 border border-blue-500/30 flex items-center justify-center shrink-0 z-10 text-blue-400 font-mono text-xs font-bold">
                          {idx + 1}
                        </div>
                        <div className="p-3 bg-slate-950/40 rounded-xl border border-slate-800/60 flex-1 space-y-2">
                          
                          {/* Visual conversion formula header */}
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-900/40 pb-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[11px] font-mono font-bold text-slate-300">
                                {step.inputQty.toLocaleString()}×
                              </span>
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${RARITY_COLORS[step.fromRarity]}`}>
                                {RARITY_LABELS[step.fromRarity]}
                              </span>
                              <ArrowRight className="h-3 w-3 text-slate-600" />
                              <span className="text-[11px] font-mono font-bold text-white">
                                {step.outputQty.toLocaleString()}×
                              </span>
                              <span className={`text-[10px] font-bold uppercase tracking-wider ${RARITY_COLORS[step.toRarity]}`}>
                                {RARITY_LABELS[step.toRarity]}
                              </span>
                            </div>
                          </div>

                          {/* Technical Merge Cost Breakdown */}
                          <div className="grid grid-cols-2 gap-4 text-xs font-medium text-slate-400">
                            <div>
                              <p className="text-[9px] uppercase font-bold text-slate-500">Discounted Merge Fee/ea</p>
                              <p className="font-mono text-slate-300 mt-0.5">{step.discountedMergeFee.toFixed(4)} RLT</p>
                            </div>
                            <div className="text-right">
                              <p className="text-[9px] uppercase font-bold text-slate-500">Step Total Merge Cost</p>
                              <p className="font-mono text-slate-300 mt-0.5">{step.totalStepFee.toFixed(4)} RLT</p>
                            </div>
                          </div>

                        </div>
                      </div>
                    )
                  })}

                  {/* Summary Total Step */}
                  {(() => {
                    const finalPathStats = computePathwayAnalysis(selectedPart, activePathway)
                    return (
                      <div className="flex items-start gap-4 relative">
                        <div className="w-8 h-8 rounded-full bg-emerald-950/30 border border-emerald-500/20 flex items-center justify-center shrink-0 z-10 text-emerald-400 font-mono text-xs">
                          🏆
                        </div>
                        <div className="p-4 bg-emerald-950/10 border border-emerald-800/30 rounded-2xl flex-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                          <div className="space-y-0.5">
                            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Final Goal Achieved</h4>
                            <p className="text-xs text-slate-400">
                              Completed {targetQty}× <span className={`font-semibold uppercase ${RARITY_COLORS[targetRarity]}`}>{RARITY_LABELS[targetRarity]}</span> components.
                            </p>
                          </div>
                          
                          <div className="space-y-1 text-left sm:text-right shrink-0">
                            <p className="text-[10px] text-slate-500 uppercase tracking-widest font-bold">Summing Route Total</p>
                            <p className="text-lg font-mono font-bold text-white">{finalPathStats.totalCost.toFixed(4)} RLT</p>
                            <p className="text-[10.5px] text-slate-400">
                              Direct Buy total: <span className="font-mono text-slate-400">{(finalPathStats.directBuyTotalCost).toFixed(4)} RLT</span>
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })()}

                </div>
              </motion.div>
            )}
          </AnimatePresence>

        </div>

      </div>

    </div>
  )
}
