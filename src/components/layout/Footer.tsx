import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Heart, X, QrCode, Copy, Check, Info } from 'lucide-react'
import { RC } from '../../lib/utils'

// ── Donation options ──────────────────────────
const DONATION_OPTIONS = [
  {
    id:     'maya',
    symbol: 'Maya',
    name:   'Maya',
    qr:     '/qrs/maya.jpg',
    icon:   '/currencies/maya.webp',
    value:  null,
  },
  {
    id:     'gcash',
    symbol: 'GCash',
    name:   'GCash',
    qr:     '/qrs/gcash.jpg',
    icon:   '/currencies/gcash.webp',
    value:  null,
  },
  {
    id:     'btc',
    symbol: 'BTC',
    name:   'Bitcoin',
    value:  'bc1qygj65t5zjn7xttvgs0nkemjyj5hluqug2x8c3x',
    qr:     '/qrs/btc.jpg',
    icon:   RC.currencyIcon('btc'),
  },
  {
    id:     'eth',
    symbol: 'ETH',
    name:   'Ethereum',
    value:  '0x0535Eb9b17cc84cCF1fd6fBAD38ccafd5E789597',
    qr:     '/qrs/eth.jpg',
    icon:   RC.currencyIcon('eth'),
  },
  {
    id:     'bnb',
    symbol: 'BNB',
    name:   'BSC',
    value:  '0x0535Eb9b17cc84cCF1fd6fBAD38ccafd5E789597',
    qr:     '/qrs/bnb.jpg',
    icon:   RC.currencyIcon('bnb'),
  },
  {
    id:     'sol',
    symbol: 'SOL',
    name:   'Solana',
    value:  'At8TFKEMjzzv5hmDbp2Z7UGEzBpL9F4hyTX8dxuKUZPo',
    qr:     '/qrs/sol.jpg',
    icon:   RC.currencyIcon('sol'),
  },
  {
    id:     'trx',
    symbol: 'TRX',
    name:   'Tron',
    value:  'TCaxuDwtSHDGmkHL6k4has1LVsFbRAosb3',
    qr:     '/qrs/trx.jpg',
    icon:   RC.currencyIcon('trx'),
  },
]

type DonationOption = typeof DONATION_OPTIONS[number]

function formatAddress(addr: string): string {
  if (addr.length <= 16) return addr
  return `${addr.slice(0, 8)}...${addr.slice(-8)}`
}

// ── Support Modal ─────────────────────────────
function SupportModal({ onClose }: { onClose: () => void }) {
  const [copiedId,   setCopiedId]   = useState<string | null>(null)
  const [selectedQr, setSelectedQr] = useState<DonationOption | null>(null)

  const copyToClipboard = async (value: string, id: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedId(id)
      setTimeout(() => setCopiedId(null), 2000)
    } catch { /* clipboard unavailable */ }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm"
      />

      {/* Panel */}
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.9, y: 20 }}
        className="relative w-full max-w-md bg-[#1a1328] border border-slate-700/50 rounded-3xl p-8 shadow-2xl overflow-hidden"
      >
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-emerald-500/10 blur-3xl rounded-full" />

        <div className="relative">
          {/* Header */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                <Heart className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="font-display font-bold text-xl text-white">Support Project</h3>
                <p className="text-xs text-slate-400">Completely optional but appreciated ❣️</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-slate-800 rounded-full text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Donation list */}
          <div className="space-y-1 max-h-[380px] overflow-y-auto pr-1 scrollbar-thin">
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
                    <p className="font-mono text-[11px] text-slate-500 truncate">
                      {formatAddress(opt.value)}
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
                        ? <Check className="w-4 h-4 text-emerald-400" />
                        : <Copy className="w-4 h-4" />
                      }
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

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
    </div>
  )
}

// ── Footer ────────────────────────────────────
export function Footer() {
  const [showSupport, setShowSupport] = useState(false)

  return (
    <>
      <footer className="py-4 px-6 border-t border-slate-800 bg-[#0f0b17] mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Left */}
          <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-start">
            <img
              src="/icons/hamster-devil.png"
              alt="RollerToolkit"
              className="w-5 h-5 object-contain [image-rendering:pixelated]"
              onError={e => { (e.target as HTMLImageElement).style.display = 'none' }}
            />
            <span className="text-sm text-white font-medium">RollerToolkit</span>
            <span className="text-slate-700">|</span>
            <span className="text-xs text-slate-400">
              Built for Rollers by{' '}
              <a
                href="https://rollercoin.com/p/johann"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                @notrllyanangel
              </a>
            </span>
            <span className="text-slate-700">|</span>
            <button
              onClick={() => setShowSupport(true)}
              className="flex items-center gap-1 text-xs font-semibold text-emerald-500/70 hover:text-emerald-400 transition-all group"
            >
              <Heart className="w-3 h-3 fill-emerald-500/20 group-hover:fill-emerald-400 transition-all" />
              Support
            </button>
          </div>

          {/* Right */}
          <p className="text-xs text-slate-500 text-center sm:text-right">
            For suggestions or issues, find me in the general or Pilipino channel on{' '}
            <a
              href="https://discord.gg/rollercoin"
              target="_blank"
              rel="noopener noreferrer"
              className="text-indigo-400 hover:text-indigo-300 transition-colors"
            >
              Discord
            </a>
          </p>
        </div>
      </footer>

      {/* Support modal */}
      <AnimatePresence>
        {showSupport && (
          <SupportModal onClose={() => setShowSupport(false)} />
        )}
      </AnimatePresence>
    </>
  )
}