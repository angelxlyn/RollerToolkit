import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, QrCode, Copy, Check, Info } from 'lucide-react'
import { RC } from '../../lib/utils'

// ── Donation options ──────────────────────────
const DONATION_OPTIONS = [
  {
    id: 'btc',
    symbol: 'BTC',
    name: 'Bitcoin',
    value: 'bc1qraeuvmcdrkc885un98t0p6eexe9f2aylfavqud',
    qr: '/qrs/btc.png',
    icon: RC.currencyIcon('btc'),
  },
  {
    id: 'eth',
    symbol: 'ETH',
    name: 'Ethereum',
    value: '0xfD8a46c0971e9AEc2Dc0FEAD86Ed80fD7CCf9Ac3',
    qr: '/qrs/eth.png',
    icon: RC.currencyIcon('eth'),
  },
  {
    id: 'bnb',
    symbol: 'BNB',
    name: 'BSC',
    value: '0xfD8a46c0971e9AEc2Dc0FEAD86Ed80fD7CCf9Ac3',
    qr: '/qrs/bnb.png',
    icon: RC.currencyIcon('bnb'),
  },
  {
    id: 'pol',
    symbol: 'POL',
    name: 'Polygon',
    value: '0xfD8a46c0971e9AEc2Dc0FEAD86Ed80fD7CCf9Ac3',
    qr: '/qrs/pol.png',
    icon: RC.currencyIcon('pol'),
  },
  {
    id: 'sol',
    symbol: 'SOL',
    name: 'Solana',
    value: '6Q1Xshr2sWc1szrKMu9D1uxYz4na6FrRW7sVJjrXPf32',
    qr: '/qrs/sol.png',
    icon: RC.currencyIcon('sol'),
  },
  {
    id: 'trx',
    symbol: 'TRX',
    name: 'Tron',
    value: 'TP7w2VHFALwTDebaEMyevaLinXMpL5rDwe',
    qr: '/qrs/trx.png',
    icon: RC.currencyIcon('trx'),
  },
  {
    id: 'maya',
    symbol: 'Maya',
    name: 'Maya',
    qr: '/qrs/maya.jpg',
    icon: '/currencies/maya.webp',
    value: null,
  },
  {
    id: 'gcash',
    symbol: 'GCash',
    name: 'GCash',
    qr: '/qrs/gcash.jpg',
    icon: '/currencies/gcash.webp',
    value: null,
  },
]

type DonationOption = typeof DONATION_OPTIONS[number]

/** Donation addresses with copy buttons and QR codes (used by the Support app). */
export function DonationList() {
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [selectedQr, setSelectedQr] = useState<DonationOption | null>(null)

  const copyToClipboard = async (value: string, id: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <>
      {/* Donation list */}
      <div className="space-y-1 ">
        {DONATION_OPTIONS.map(opt => (
          <div
            key={opt.id}
            className="flex items-center gap-3 p-3 hover:bg-white/5 rounded-2xl transition-all"
          >
            {/* Icon */}
            <div className="w-11 h-11 rounded-full bg-slate-800 border border-white/5 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={opt.icon}
                alt={opt.symbol}
                className="w-full h-full object-cover"
                onError={e => {
                  const el = e.target as HTMLImageElement
                  el.style.display = 'none'
                  if (el.parentElement) {
                    el.parentElement.innerHTML = `<span class="text-white font-bold text-xs">${opt.symbol[0]}</span>`
                  }
                }}
              />
            </div>

            {/* Info */}
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-0.5">
                <span className="text-sm font-bold text-white">{opt.symbol}</span>
                <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[10px] text-slate-400">{opt.name}</span>
              </div>
              {opt.value && (
                // the full address (it wraps when the window is narrow), so it can be checked at a glance
                <p className="font-mono text-[11px] text-slate-400 break-all select-all">
                  {opt.value}
                </p>
              )}
            </div>

            {/* Actions */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => setSelectedQr(opt)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all"
                title="Show QR Code"
              >
                <QrCode className="w-4 h-4" />
              </button>
              {opt.value && (
                <button
                  onClick={() => copyToClipboard(opt.value!, opt.id)}
                  className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-all"
                  title="Copy Address"
                >
                  {copiedId === opt.id
                    ? <Check className="w-4 h-4 text-fuchsia-400" />
                    : <Copy className="w-4 h-4" />
                  }
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* QR Modal */}
      <AnimatePresence>
        {selectedQr && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedQr(null)}
              className="absolute inset-0 bg-slate-950/90 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="relative bg-white rounded-[2rem] p-8 shadow-2xl max-w-xs w-full flex flex-col items-center"
            >
              <button
                onClick={() => setSelectedQr(null)}
                className="absolute top-4 right-4 p-2 bg-slate-100 hover:bg-slate-200 rounded-full text-slate-500 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Warning */}
              {selectedQr.value && (
                <div className="w-full mb-4 bg-amber-50 border border-amber-200 rounded-2xl p-3 flex gap-2 items-start">
                  <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <p className="text-amber-800 text-[12px] leading-snug">
                    Only send <strong>{selectedQr.name} ({selectedQr.symbol})</strong> to this address. Other assets will be lost.
                  </p>
                </div>
              )}

              {/* QR image */}
              <div className="w-full aspect-square bg-white rounded-2xl p-2 border-4 border-slate-100">
                <img
                  src={selectedQr.qr}
                  alt={`${selectedQr.name} QR`}
                  className="w-full h-full object-contain"
                />
              </div>

              <p className="text-[10px] text-slate-400 font-medium uppercase tracking-widest mt-4">
                Thank you for your support!
              </p>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  )
}
