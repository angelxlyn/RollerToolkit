/**
 * Draws a shareable PNG of the earnings: league + power on top, then one line
 * per coin. Drawn on a canvas (not a page screenshot) so it looks the same everywhere.
 */
export interface ImageRow {
  symbol: string
  label: string
  icon?: string
  inGame: boolean
  daily: string
  weekly: string
  monthly: string
  custom?: string
  usdDaily?: string
}

export interface ImageInput {
  league: string
  leagueIcon?: string
  power: string
  subtitle?: string      // e.g. "Network stats: RollerCoin daily average (2026-11-13)"
  customLabel?: string   // header of the custom column ("5 days 3 hours")
  rows: ImageRow[]
  splitNote?: string     // e.g. "Power split: BTC 50% · DOGE 50% → $1.32/day"
}

function loadImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise(resolve => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

// RollerCoin's coin icons can't be drawn on a canvas (no CORS), so draw a simple coin badge instead
const COIN_COLORS: Record<string, string> = {
  BTC: '#f7931a', ETH: '#627eea', LTC: '#345d9d', BNB: '#f3ba2f', POL: '#8247e5', XRP: '#23292f', DOGE: '#c2a633',
  TRX: '#ef0027', SOL: '#14f195', ALGO: '#6b7280', USDT: '#26a17b', RLT: '#a855f7', RST: '#e879f9', HMT: '#f59e0b',
}
function coinBadge(ctx: CanvasRenderingContext2D, symbol: string, cx: number, cy: number) {
  ctx.save()
  ctx.fillStyle = COIN_COLORS[symbol] ?? '#7c3aed'
  ctx.beginPath(); ctx.arc(cx, cy, 11, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.5; ctx.stroke()
  ctx.fillStyle = symbol === 'SOL' ? '#0b0b0b' : '#ffffff'
  ctx.font = '700 11px DM Sans, system-ui, sans-serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(symbol[0], cx, cy + 0.5)
  ctx.restore()
}

export async function renderEarningsImage(input: ImageInput): Promise<Blob> {
  const W = 980
  const PAD = 36
  const ROW_H = 46
  const hasCustom = !!input.customLabel
  const headerH = 150
  const tableTop = headerH + 30
  const footerH = input.splitNote ? 86 : 56
  const H = tableTop + 40 + input.rows.length * ROW_H + footerH
  const scale = 2 // sharp on high-DPI screens

  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)

  // Background
  const bg = ctx.createLinearGradient(0, 0, W, H)
  bg.addColorStop(0, '#1a0b3d'); bg.addColorStop(0.55, '#140a2e'); bg.addColorStop(1, '#2a0f45')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, W, H)
  ctx.fillStyle = 'rgba(232,121,249,0.10)'
  ctx.beginPath(); ctx.arc(W - 80, 40, 160, 0, Math.PI * 2); ctx.fill()

  const font = (size: number, weight = 500, family = 'DM Sans, system-ui, sans-serif') => `${weight} ${size}px ${family}`
  const mono = (size: number, weight = 500) => font(size, weight, '"JetBrains Mono", ui-monospace, monospace')

  // Header: league badge, league, power
  const [leagueImg, ...icons] = await Promise.all([loadImage(input.leagueIcon), ...input.rows.map(r => loadImage(r.icon))])
  let x = PAD
  if (leagueImg) { ctx.drawImage(leagueImg, PAD, 28, 84, 84); x = PAD + 100 }
  ctx.fillStyle = '#e9d5ff'
  ctx.font = font(15, 600)
  ctx.fillText('ROLLERTOOLKIT · EARNINGS', x, 46)
  ctx.fillStyle = '#ffffff'
  ctx.font = font(30, 700, 'Rajdhani, DM Sans, sans-serif')
  ctx.fillText(input.league, x, 82)
  ctx.font = mono(20, 600)
  ctx.fillStyle = '#f0abfc'
  ctx.fillText(input.power, x, 112)
  if (input.subtitle) {
    ctx.font = font(13)
    ctx.fillStyle = '#a89cc0'
    ctx.fillText(input.subtitle, PAD, headerH - 8)
  }

  // Table header
  const cols = [
    { key: 'daily' as const, label: 'Daily', x: hasCustom ? 470 : 520 },
    { key: 'weekly' as const, label: 'Weekly', x: hasCustom ? 600 : 680 },
    { key: 'monthly' as const, label: 'Monthly', x: hasCustom ? 730 : 840 },
    ...(hasCustom ? [{ key: 'custom' as const, label: input.customLabel!, x: 880 }] : []),
  ]
  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  ctx.fillRect(PAD - 12, tableTop, W - 2 * PAD + 24, 36)
  ctx.font = font(12, 700)
  ctx.fillStyle = '#a89cc0'
  ctx.textAlign = 'left'
  ctx.fillText('CURRENCY', PAD, tableTop + 23)
  ctx.textAlign = 'right'
  for (const c of cols) ctx.fillText(c.label.toUpperCase().slice(0, 18), c.x + 60, tableTop + 23)

  // Rows
  input.rows.forEach((r, i) => {
    const y = tableTop + 36 + i * ROW_H
    if (i % 2 === 1) { ctx.fillStyle = 'rgba(255,255,255,0.03)'; ctx.fillRect(PAD - 12, y, W - 2 * PAD + 24, ROW_H) }
    const icon = icons[i]
    ctx.textAlign = 'left'
    if (icon) ctx.drawImage(icon, PAD, y + 12, 22, 22)
    else coinBadge(ctx, r.symbol, PAD + 11, y + 23)
    ctx.fillStyle = '#ffffff'
    ctx.font = font(15, 700)
    ctx.fillText(r.symbol, PAD + 32, y + 22)
    ctx.fillStyle = '#7f7299'
    ctx.font = font(11)
    ctx.fillText(r.inGame ? `${r.label} · in-game` : r.label, PAD + 32, y + 37)
    ctx.textAlign = 'right'
    for (const c of cols) {
      const v = r[c.key]
      if (!v) continue
      ctx.fillStyle = '#ffffff'
      ctx.font = mono(14, 600)
      ctx.fillText(v, c.x + 60, c.key === 'daily' && r.usdDaily ? y + 21 : y + 28)
    }
    if (r.usdDaily) {
      const dailyCol = cols[0]
      ctx.fillStyle = '#4ade80'
      ctx.font = mono(11, 600)
      ctx.fillText(r.usdDaily, dailyCol.x + 60, y + 37)
    }
  })

  // Footer
  let fy = tableTop + 36 + input.rows.length * ROW_H + 30
  ctx.textAlign = 'left'
  if (input.splitNote) {
    ctx.fillStyle = '#f0abfc'
    ctx.font = font(14, 600)
    ctx.fillText(input.splitNote, PAD, fy)
    fy += 28
  }
  ctx.fillStyle = '#7f7299'
  ctx.font = font(12)
  ctx.fillText(`Each coin assumes all of your power on it · ${new Date().toLocaleString()}`, PAD, fy)
  ctx.textAlign = 'right'
  ctx.fillText('RollerToolkit', W - PAD, fy)

  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'))
}

/** Copy the image to the clipboard when the browser allows it, and always offer the download. */
export async function shareEarningsImage(blob: Blob, fileName: string): Promise<'copied' | 'downloaded'> {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  try {
    if (navigator.clipboard && 'ClipboardItem' in window) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      return 'copied'
    }
  } catch { /* clipboard not allowed: download is enough */ }
  return 'downloaded'
}
