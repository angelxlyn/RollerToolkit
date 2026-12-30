import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { RarityIcon } from '../../components/RarityIcon'
import { cn, formatHashrate } from '../../lib/utils'
import { rcImg } from '../../lib/rcImage'
import { appearancePreview, roomTileUrl } from '../../lib/roomAppearances'
import { LEVEL_NAMES, type OwnedMiner, type RackLayout } from './optimizer'
import { setDragPicture, unionRect } from './dragPicture'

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

/** where a miner is dropped: a rack, its shelf (0 = top), and the side of the shelf (0 left, 1 right) */
export interface MinerSpot { rackId: string; shelf: number; side: 0 | 1 }
/** what the stage needs for dragging while editing */
export interface StageDrag {
  kind: 'miner' | 'rack' | null              // what's being dragged now (from here or the inventory)
  minerCells?: number                        // the dragged miner's cells (a 2-cell one takes a whole shelf)
  rackRows?: number                          // the dragged rack's shelves (the spot it'd take is that tall)
  minerUid?: string                          // the miner being dragged (lit while it's carried, finger or mouse)
  blink?: { uid: string; n: number } | null  // the miner just put in (it blinks once)
  rackId?: string                            // the rack being dragged
  startMiner: (m: OwnedMiner) => void
  startRack: (id: string) => void
  end: () => void
  dropMiner: (to: MinerSpot) => void
  /** a miner dropped on a rack but not on one of its spots: the rack's first free spot */
  dropMinerOnRack: (rackId: string) => void
  dropRack: (to: { col: number; row: number }) => void
}

export function RoomStage({ room, racks, empty, background, appearanceId, editing, minerUrls, isNew, onMinerClick, onRemoveRack, drag }: {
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
  drag?: StageDrag
}) {
  // the drop spot under the pointer, lit while dragging over it
  const [over, setOver] = useState<string | null>(null)
  useEffect(() => { if (!drag?.kind) setOver(null) }, [drag?.kind])
  const dropZone = (key: string, onDrop: () => void, style: React.CSSProperties, cls = '') => (
    <div key={key} className={cn('absolute z-40 rounded-sm transition-colors', over === key ? 'bg-emerald-400/35 ring-1 ring-emerald-300' : 'bg-white/[0.06] ring-1 ring-white/20', cls)} style={style}
      onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== key) setOver(key) }}
      onDragLeave={() => setOver(o => (o === key ? null : o))}
      onDrop={e => { e.preventDefault(); setOver(null); onDrop() }} />
  )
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
    <div ref={box} data-room-scale={k} className="relative w-full overflow-hidden rounded-b-xl bg-gradient-to-b from-tint-241a3d to-tint-120d20" style={{ height: H * k }}>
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
          const box = { left: x - RACK_W / 2, top: y - 120, width: RACK_W, height: 120 }
          // dragging a rack: an empty spot takes it
          if (drag?.kind === 'rack') {
            const h = rackHeight(drag.rackRows ?? 4)   // as tall as the rack being dragged
            return dropZone(`e${s.col}-${s.row}`, () => drag.dropRack({ col: s.col, row: s.row }), { ...box, top: y - h, height: h }, 'border border-dashed border-white/40')
          }
          return <div key={`e${s.col}-${s.row}`} className="absolute rounded border border-dashed border-white/25 bg-black/10" style={box} />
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
                title={`${rack.name}${rack.bonus > 0 ? ` · +${rack.bonus}%` : ''} · ${formatHashrate(layout.rawPower)}${editing && drag ? ' · drag to move it' : ''}`}
                dragged={drag?.rackId === rack.id}
                drag={editing && drag ? {
                  start: (e: React.DragEvent<HTMLDivElement>) => {
                    // the picture that follows the pointer: this rack and its miners only
                    const frame = e.currentTarget.getBoundingClientRect()
                    const miners = [...document.querySelectorAll<HTMLElement>(`[data-rack-miner="${CSS.escape(rack.id)}"]`)]
                    // (each miner with its rarity badge, which sits just above it)
                    const area = unionRect([frame, ...miners.flatMap(m => [...m.querySelectorAll('img')].map(i => i.getBoundingClientRect()))])
                    setDragPicture(e, area, [
                      { img: e.currentTarget.querySelector('img'), clip: frame },
                      ...miners.flatMap(m => [...m.querySelectorAll('img')].map(img => ({ img }))),
                    ])
                    drag.startRack(rack.id)
                  },
                  end: drag.end,
                } : undefined} />
              {/* dragging another rack: drop it here to swap places */}
              {drag?.kind === 'rack' && dropZone(`r${rack.id}`, () => drag.dropRack({ col, row }), { left: x - RACK_W / 2, top: y - h, width: RACK_W, height: h })}
              {/* dragging a miner: anywhere on the rack (a little past its edges too) puts it on the first free spot;
                  easier on a phone than hitting one shelf. The shelf spots on top still place it exactly. */}
              {drag?.kind === 'miner' && dropZone(`a${rack.id}`, () => drag.dropMinerOnRack(rack.id),
                { left: x - RACK_W / 2 - 6, top: y - h - 6, width: RACK_W + 12, height: h + 12 }, '!z-[39] !bg-transparent')}
              {/* dragging a miner: each shelf's two halves take it (a 2-cell miner takes the whole shelf) */}
              {drag?.kind === 'miner' && Array.from({ length: rack.rows }, (_, i) => {
                const foot = y - 10 - SHELF * (rack.rows - 1 - i)
                // a 2-cell miner: one spot for the whole shelf; a 1-cell one: the left and right halves
                if ((drag.minerCells ?? 1) >= 2) {
                  return dropZone(`m${rack.id}:${i}:0`, () => drag.dropMiner({ rackId: rack.id, shelf: i, side: 0 }),
                    { left: x - RACK_W / 2 + 4, top: foot - 28, width: RACK_W - 8, height: 30 })
                }
                return ([0, 1] as const).map(side => dropZone(`m${rack.id}:${i}:${side}`, () => drag.dropMiner({ rackId: rack.id, shelf: i, side }),
                  { left: x - RACK_W / 2 + 4 + side * (RACK_W / 2 - 4), top: foot - 28, width: RACK_W / 2 - 4, height: 30 }))
              })}
              {rack.bonus > 0 && (
                <span className="absolute z-20 rounded bg-purple-600/90 px-[3px] text-[7px] font-bold leading-[10px] text-white" style={{ left: x - RACK_W / 2, top: y - h - 2 }}>+{rack.bonus}%</span>
              )}
              {/* on touch screens (no hover) it's always shown, with a bigger area to tap around it */}
              {editing && (
                <button type="button" onClick={() => onRemoveRack(rack.id)} title="Take this rack down (its miners go back to the inventory)"
                  className="absolute z-30 grid h-[13px] w-[13px] place-items-center rounded-full border border-slate-500 bg-slate-900 text-slate-300 opacity-0 transition hover:border-red-400 hover:text-red-300 group-hover/rack:opacity-100 [@media(hover:none)]:opacity-100 before:absolute before:content-[''] [@media(hover:none)]:before:-inset-[10px]"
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
                    <MinerSprite key={drag?.blink?.uid === m.uid ? `${m.uid}:${drag.blink.n}` : m.uid} blink={drag?.blink?.uid === m.uid} m={m} rackId={rack.id} cx={cx} foot={foot} urls={minerUrls(m)} isNew={isNew(m)}
                      editing={editing} onClick={() => onMinerClick(m)} dragged={drag?.minerUid === m.uid}
                      drag={editing && drag ? { start: () => drag.startMiner(m), end: drag.end } : undefined} />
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
function RackSprite({ id, rows, style, title, drag, dragged }: { id: string | null; rows: number; style: React.CSSProperties; title: string; drag?: { start: (e: React.DragEvent<HTMLDivElement>) => void; end: () => void }; dragged?: boolean }) {
  const [bad, setBad] = useState(!id)
  return (
    <div className={cn('absolute overflow-hidden', drag && 'cursor-grab active:cursor-grabbing [-webkit-touch-callout:none]', dragged && 'opacity-60 outline outline-2 outline-purple-300')} style={style} title={title}
      {...(drag ? {
        draggable: true, 'data-touch-drag': '',
        onDragStart: (e: React.DragEvent<HTMLDivElement>) => { e.dataTransfer.setData('text/plain', 'rack'); e.dataTransfer.effectAllowed = 'move'; drag.start(e) },
        onDragEnd: drag.end,
      } : {})}>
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

function MinerSprite({ m, rackId, cx, foot, urls, isNew, editing, onClick, drag, dragged, blink }: {
  m: OwnedMiner; rackId: string; cx: number; foot: number; urls: string[]; isNew: boolean; editing: boolean; onClick: () => void
  drag?: { start: () => void; end: () => void }; dragged?: boolean; blink?: boolean
}) {
  const [i, setI] = useState(0)
  const w = GIF.w * GIF_SCALE, h = GIF.h * GIF_SCALE
  const spotW = m.cells >= 2 ? 58 : 29
  const rarity = rarityOf(m)
  const title = `${m.name} · ${formatHashrate(m.power)} · ${m.bonus}% · ${m.cells} cell${m.cells > 1 ? 's' : ''}${isNew ? ' · new here' : ''}${editing ? ` · click to take it off${drag ? ', or drag it' : ''}` : ''}`
  return (
    <button type="button" onClick={editing ? onClick : undefined} title={title} tabIndex={editing ? 0 : -1} data-rack-miner={rackId}
      {...(drag ? {
        draggable: true, 'data-touch-drag': '',
        onDragStart: (e: React.DragEvent<HTMLButtonElement>) => {
          e.dataTransfer.setData('text/plain', m.name); e.dataTransfer.effectAllowed = 'move'
          // the picture that follows the pointer: just this miner, with its rarity badge
          const imgs = [...e.currentTarget.querySelectorAll('img')]
          if (imgs.length) setDragPicture(e, unionRect(imgs.map(i => i.getBoundingClientRect())), imgs.map(img => ({ img })))
          drag.start()
        },
        onDragEnd: drag.end,
      } : {})}
      className={cn('absolute z-10 [-webkit-touch-callout:none]', dragged && 'opacity-50 outline outline-1 outline-purple-300', blink && 'animate-tap-blink rounded-sm', editing ? 'cursor-pointer hover:outline hover:outline-1 hover:outline-red-400/80' : 'cursor-default', isNew && 'outline outline-1 outline-purple-400/80')}
      style={{ left: cx - spotW / 2, top: foot - 25, width: spotW, height: 25 }}>
      {i < urls.length ? (
        <img src={urls[i]} alt="" draggable={false} onError={() => setI(n => n + 1)}
          className="pointer-events-none absolute max-w-none select-none"
          style={{ width: w, height: h, left: spotW / 2 - w / 2, top: 25 - GIF.foot * GIF_SCALE }} />
      ) : (
        <span className="absolute inset-0 grid place-items-center rounded-sm bg-slate-700/80 text-[5px] leading-none text-slate-100">{m.name}</span>
      )}
      {/* rarity on the miner's top-left corner, like the game's level badge */}
      {/* (none for common, like the inventory) */}
      {rarity && rarity !== 'common' && <span className="pointer-events-none absolute z-10" style={{ left: -3, top: -9 }}><RarityIcon rarity={rarity} size={8} /></span>}
    </button>
  )
}
