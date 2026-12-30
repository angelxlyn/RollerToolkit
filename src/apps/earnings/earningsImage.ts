import { themeColor } from '../../theme/theme'
/**
 * Draws a PNG that looks like the results table on screen: league badge, league
 * name and power on top, then the same columns and rows. Drawn on a canvas so
 * it looks the same everywhere.
 */
export interface ImageCell {
  main: string
  usd?: string
  sub?: string     // grey second line (e.g. the withdraw date)
  muted?: boolean
}

export interface ImageRow {
  symbol: string
  label?: string   // full name (not drawn; the table shows only the symbol)
  icon?: string
  cells: ImageCell[]
}

export interface ImageInput {
  league: string
  leagueIcon?: string
  power: string
  columns: string[]   // headers after "Currency", same order as the cells
  rows: ImageRow[]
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
  ctx.beginPath(); ctx.arc(cx, cy, 10, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = symbol === 'SOL' ? '#0b0b0b' : '#ffffff'
  ctx.font = '700 10px DM Sans, system-ui, sans-serif'
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillText(symbol[0], cx, cy + 0.5)
  ctx.restore()
}

export async function renderEarningsImage(input: ImageInput): Promise<Blob> {
  const PAD = 20
  const CUR_W = 150
  const COL_W = 140
  const HEADER_H = 64
  const THEAD_H = 36
  const ROW_H = 52
  const W = PAD * 2 + CUR_W + input.columns.length * COL_W
  const H = HEADER_H + THEAD_H + input.rows.length * ROW_H + 8
  const scale = 2 // sharp on high-DPI screens

  const canvas = document.createElement('canvas')
  canvas.width = W * scale
  canvas.height = H * scale
  const ctx = canvas.getContext('2d')!
  ctx.scale(scale, scale)
  ctx.textBaseline = 'alphabetic'

  const font = (size: number, weight = 500) => `${weight} ${size}px DM Sans, system-ui, sans-serif`
  const mono = (size: number, weight = 500) => `${weight} ${size}px "JetBrains Mono", ui-monospace, monospace`

  // Card background, like the app
  ctx.fillStyle = themeColor('tint-1a1328')
  ctx.fillRect(0, 0, W, H)

  // Header: league badge, league name, power
  const [leagueImg, ...icons] = await Promise.all([loadImage(input.leagueIcon), ...input.rows.map(r => loadImage(r.icon))])
  let x = PAD
  if (leagueImg) { ctx.drawImage(leagueImg, PAD, 14, 36, 36); x += 46 }
  ctx.fillStyle = '#ffffff'
  ctx.font = font(16, 700)
  ctx.textAlign = 'left'
  ctx.fillText(input.league, x, 38)
  const nameW = ctx.measureText(input.league).width
  ctx.fillStyle = themeColor('c-purple-300')
  ctx.font = mono(15, 600)
  ctx.fillText(input.power, x + nameW + 12, 38)

  const line = (y: number) => { ctx.fillStyle = 'rgba(100,116,139,0.3)'; ctx.fillRect(0, y, W, 1) }
  line(HEADER_H)

  // Column headers
  const colRight = (i: number) => PAD + CUR_W + (i + 1) * COL_W
  ctx.font = font(11, 700)
  ctx.fillStyle = '#94a3b8'
  ctx.fillText('CURRENCY', PAD, HEADER_H + 23)
  ctx.textAlign = 'right'
  input.columns.forEach((c, i) => ctx.fillText(c.toUpperCase(), colRight(i), HEADER_H + 23))
  line(HEADER_H + THEAD_H)

  // Rows
  input.rows.forEach((r, ri) => {
    const y = HEADER_H + THEAD_H + ri * ROW_H
    ctx.textAlign = 'left'
    const icon = icons[ri]
    if (icon) ctx.drawImage(icon, PAD, y + 16, 20, 20)
    else coinBadge(ctx, r.symbol, PAD + 10, y + 26)
    ctx.fillStyle = '#ffffff'
    ctx.font = font(14, 500)
    ctx.fillText(r.symbol, PAD + 30, y + 31)   // symbol only, like the table (no full name under it)

    ctx.textAlign = 'right'
    r.cells.forEach((cell, i) => {
      const rx = colRight(i)
      if (cell.muted) {
        ctx.fillStyle = '#94a3b8'; ctx.font = mono(12)
        ctx.fillText(cell.main, rx, y + 30)
        return
      }
      const second = cell.usd ?? cell.sub
      ctx.fillStyle = '#cbd5e1'; ctx.font = mono(14)
      ctx.fillText(cell.main, rx, second ? y + 23 : y + 30)
      if (second) {
        ctx.fillStyle = cell.usd ? '#4ade80' : '#64748b'; ctx.font = font(12, 500)
        ctx.fillText(second, rx, y + 40)
      }
    })
    if (ri < input.rows.length - 1) line(y + ROW_H)
  })

  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'))
}

/** Copy the image to the clipboard. */
export async function copyEarningsImage(blob: Blob): Promise<void> {
  if (!navigator.clipboard || !('ClipboardItem' in window)) throw new Error('Clipboard not supported in this browser')
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
}
