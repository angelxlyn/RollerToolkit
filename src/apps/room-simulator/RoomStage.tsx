import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { RarityIcon } from '../../components/RarityIcon'
import { cn, formatHashrate } from '../../lib/utils'
import { rcImg } from '../../lib/rcImage'
import { appearancePreview, roomTileUrl } from '../../lib/roomAppearances'
import { LEVEL_NAMES, type OwnedMiner, type RackLayout } from './optimizer'

/**
 * A room drawn like RollerCoin's game (measured from its Phaser scene):
 *   - the room is 720×450, made of 4×3 background tiles of 180×150;
 *   - racks stand on fixed spots (bottom-centre): x = 48, 133, 228, 313, 408, 493, 588, 673;
 *     y = 289 and 439 in room 1, 139, 289 and 439 in rooms 2–4;
 *   - a rack picture is 75 px wide and 120 px tall for 4 shelves (32 px per shelf less for fewer);
 *   - miners stand on shelves 10, 42, 74, 106 px above the rack's foot: a 2-cell miner is 58×25 and
 *     centred, a 1-cell miner is ~29 px wide, 17 px left or right of the centre.
 * Racks use the game's rack picture; miners their animated market GIF, scaled to the game's size.
 */

const COL_X = [48, 133, 228, 313, 408, 493, 588, 673]
const ROW_Y: Record<number, number[]> = { 1: [289, 439] }
const BIG_ROW_Y = [139, 289, 439]
const W = 720, H = 450
const RACK_W = 75
const SHELF = 32
const GAME = 'https://static.rollercoin.com/static/img/game/room'
const REGULAR_RACK = '5a4e4aca032ecc8ffe42ed81'

export interface StageRack { layout: RackLayout; col: number; row: number }

const rackHeight = (rows: number) => 120 - (4 - rows) * SHELF
const rarityOf = (m: OwnedMiner) => (m.level != null ? LEVEL_NAMES[m.level]?.toLowerCase() : null)

export function RoomStage({ room, racks, empty, background, appearanceId, editing, minerUrls, isNew, onMinerClick, onRemoveRack }: {
  room: number
  racks: StageRack[]
  empty: { col: number; row: number }[]
  background: string | null                  // sprite folder ("room9_done"), null = plain
  appearanceId: string
  editing: boolean
  minerUrls: (m: OwnedMiner) => string[]      // the miner's market pictures (animated GIF first)
  isNew: (m: OwnedMiner) => boolean
  onMinerClick: (m: OwnedMiner) => void
  onRemoveRack: (id: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [k, setK] = useState(1)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setK(Math.max(0.3, e.contentRect.width / W)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const rowY = ROW_Y[room] ?? BIG_ROW_Y

  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-b-xl bg-gradient-to-b from-tint-241a3d to-tint-120d20" style={{ height: H * k }}>
      <div className="absolute left-0 top-0 origin-top-left [image-rendering:pixelated]" style={{ width: W, height: H, transform: `scale(${k})` }}>
        {/* background tiles */}
        {background && Array.from({ length: 12 }, (_, i) => (
          <img key={i} src={roomTileUrl(background, room, i)} alt="" draggable={false}
            className="absolute select-none pointer-events-none" style={{ left: (i % 4) * 180, top: Math.floor(i / 4) * 150, width: 180, height: 150 }}
            onError={e => { e.currentTarget.style.visibility = 'hidden' }} />
        ))}
        {room === 1 && (
          <img src={appearancePreview(appearanceId)} alt="" draggable={false}
            className="absolute left-0 top-0 h-[450px] w-[720px] select-none pointer-events-none [image-rendering:pixelated]"
            onError={e => { e.currentTarget.style.display = 'none' }} />
        )}

        {/* empty rack spots: only shown while editing */}
        {editing && empty.map(s => {
          const x = COL_X[s.col], y = rowY[s.row]
          if (x == null || y == null) return null
          return <div key={`e${s.col}-${s.row}`} className="absolute rounded border border-dashed border-white/25 bg-black/10" style={{ left: x - RACK_W / 2, top: y - 120, width: RACK_W, height: 120 }} />
        })}

        {/* racks, back rows first so the front ones overlap them */}
        {[...racks].sort((a, b) => a.row - b.row).map(({ layout, col, row }) => {
          const x = COL_X[col], y = rowY[row]
          if (x == null || y == null) return null
          const { rack } = layout
          const h = rackHeight(rack.rows)
          return (
            <div key={rack.id} className="group/rack">
              <RackSprite id={rack.imageId ?? (rack.rows === 4 ? REGULAR_RACK : null)} rows={rack.rows}
                style={{ left: x - RACK_W / 2, top: y - h, width: RACK_W, height: h }}
                title={`${rack.name}${rack.bonus > 0 ? ` · +${rack.bonus}%` : ''} · ${formatHashrate(layout.rawPower)}`} />
              {rack.bonus > 0 && (
                <span className="absolute z-20 rounded bg-purple-600/90 px-[3px] text-[7px] font-bold leading-[10px] text-white" style={{ left: x - RACK_W / 2, top: y - h - 2 }}>+{rack.bonus}%</span>
              )}
              {editing && (
                <button type="button" onClick={() => onRemoveRack(rack.id)} title="Take this rack down (its miners go back to the inventory)"
                  className="absolute z-30 grid h-[13px] w-[13px] place-items-center rounded-full border border-slate-500 bg-slate-900 text-slate-300 opacity-0 transition hover:border-red-400 hover:text-red-300 group-hover/rack:opacity-100"
                  style={{ left: x + RACK_W / 2 - 10, top: y - h - 4 }}>
                  <X className="h-[9px] w-[9px]" />
                </button>
              )}
              {layout.rows.map((shelf, i) => {
                const foot = y - 10 - SHELF * (rack.rows - 1 - i)
                let cell = 0
                return shelf.map(m => {
                  const cells = Math.min(2, m.cells)
                  const cx = cells >= 2 ? x : x + (cell === 0 ? -17 : 17)
                  cell += cells
                  return (
                    <MinerSprite key={m.uid} m={m} cx={cx} foot={foot} urls={minerUrls(m)} isNew={isNew(m)}
                      editing={editing} onClick={() => onMinerClick(m)} />
                  )
                })
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** a rack's game picture (a sheet of 2 frames: the first is drawn); a plain rack when there's none */
function RackSprite({ id, rows, style, title }: { id: string | null; rows: number; style: React.CSSProperties; title: string }) {
  const [bad, setBad] = useState(!id)
  return (
    <div className="absolute overflow-hidden" style={style} title={title}>
      {!bad ? (
        <img src={rcImg(`${GAME}/rack/${id}.png?v=1.0.0`)} alt="" draggable={false} onError={() => setBad(true)}
          className="absolute left-0 top-0 h-full max-w-none select-none" style={{ width: '200%' }} />
      ) : (
        <div className="absolute inset-x-[6px] inset-y-[2px] rounded-sm border-2 border-slate-500/80 bg-slate-800/60">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="absolute inset-x-0 h-[3px] bg-slate-500/80" style={{ bottom: 6 + i * SHELF }} />
          ))}
        </div>
      )}
    </div>
  )
}

/** a miner on its shelf, at the game's size; click it while editing to take it off */
// Miners use their animated market GIF: a 126×100 picture where a 2-cell miner is ~101 px wide and
// stands on y≈72. In the game a 2-cell miner is 58 px wide; drawn a little smaller (52 px) so full
// shelves don't look crowded, still standing on the same spot.
const GIF = { w: 126, h: 100, twoCellW: 101, foot: 72 }
const GIF_SCALE = 52 / GIF.twoCellW

function MinerSprite({ m, cx, foot, urls, isNew, editing, onClick }: {
  m: OwnedMiner; cx: number; foot: number; urls: string[]; isNew: boolean; editing: boolean; onClick: () => void
}) {
  const [i, setI] = useState(0)
  const w = GIF.w * GIF_SCALE, h = GIF.h * GIF_SCALE
  const spotW = m.cells >= 2 ? 58 : 29
  const rarity = rarityOf(m)
  const title = `${m.name} · ${formatHashrate(m.power)} · ${m.bonus}% · ${m.cells} cell${m.cells > 1 ? 's' : ''}${isNew ? ' · new here' : ''}${editing ? ' · click to take it off' : ''}`
  return (
    <button type="button" onClick={editing ? onClick : undefined} title={title} tabIndex={editing ? 0 : -1}
      className={cn('absolute z-10', editing ? 'cursor-pointer hover:outline hover:outline-1 hover:outline-red-400/80' : 'cursor-default', isNew && 'outline outline-1 outline-purple-400/80')}
      style={{ left: cx - spotW / 2, top: foot - 25, width: spotW, height: 25 }}>
      {i < urls.length ? (
        <img src={urls[i]} alt="" draggable={false} onError={() => setI(n => n + 1)}
          className="pointer-events-none absolute max-w-none select-none"
          style={{ width: w, height: h, left: spotW / 2 - w / 2, top: 25 - GIF.foot * GIF_SCALE }} />
      ) : (
        <span className="absolute inset-0 grid place-items-center rounded-sm bg-slate-700/80 text-[5px] leading-none text-slate-100">{m.name}</span>
      )}
      {/* rarity on the miner's top-left corner, like the game's level badge */}
      {rarity && <span className="pointer-events-none absolute z-10" style={{ left: -3, top: -9 }}><RarityIcon rarity={rarity} size={8} /></span>}
    </button>
  )
}
