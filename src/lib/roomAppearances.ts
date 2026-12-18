import { useEffect, useState } from 'react'
import { supabase } from './supabase'
import { LOCAL_ADMIN, localRows } from './localAdmin'
import { rcImg } from './rcImage'

/**
 * Room looks ("appearances" in RollerCoin's market). The game draws each room from 4×3 tiles of
 * 180×150 px: static.rollercoin.com/static/rooms/sprites/<folder>/room_pc/01…12.png for room 1 and
 * …/room_else/01…12.png for rooms 2–4. The folder for each appearance id is built into the game's
 * code (not in the market response), so the known ones are listed here; the admin can set it for new ones.
 */

export interface RoomAppearance {
  id: string
  name: string
  folder: string | null     // "room9_done"; null = not known yet (no picture)
  price: number | null      // RLT
  outOfStock?: boolean
  notForSale?: boolean
}

/** appearance id → sprite folder, from RollerCoin's game code */
export const APPEARANCE_FOLDERS: Record<string, string> = {
  '60703ad365dce86c863214b2': 'room1_done',   // Default Room
  '60703a4f65dce86c8632135d': 'room2_done',   // Advanced room
  '60770a4665dce86c866dd720': 'room3_done',   // Office
  '66b219e575144c8c23918e0c': 'room4_done',   // President's Office
  '650bf361ca0c3f2459aaf12a': 'room5_done',   // Pleasantville
  '631dc2b5a8ce53056901eade': 'room6_done',   // Magician's Lair
  '62a0e9459b5a37db46cc4503': 'room7_done',   // Summer Vacation
  '650c26c102ce3f2460b6222f': 'room8_done',   // RollerAcademy Campus
  '61c0bd3fa258d58160adf446': 'room9_done',   // Night before Christmas
  '63932dabf4875ce94e96a803': 'room10_done',  // Dance Floor
  '65731d155e30374db2825d31': 'room11_done',  // Yuletide Cottage
  '647494d3547cfab9a2386aa2': 'room12_done',  // Roller Coin Party Palace
  '67dac187dd73b4043cd60489': 'room13_done',  // Red Room
  '693a9f708d7237033a02ffc1': 'room14_done',  // Faculty Lounge
  '69ef6cf59e4a87672a644296': 'room15_done',  // Fishing Cabin
}
/** the look a room has when the player hasn't picked one (RollerCoin's default_room_skin_appearance_id) */
export const DEFAULT_APPEARANCE = '60703a4f65dce86c8632135d'

const BUILT_IN_NAMES: Record<string, string> = {
  '60703ad365dce86c863214b2': 'Default Room', '60703a4f65dce86c8632135d': 'Advanced room', '60770a4665dce86c866dd720': 'Office',
  '66b219e575144c8c23918e0c': 'President’s Office', '650bf361ca0c3f2459aaf12a': 'Pleasantville', '631dc2b5a8ce53056901eade': 'Magician’s Lair',
  '62a0e9459b5a37db46cc4503': 'Summer Vacation', '650c26c102ce3f2460b6222f': 'RollerAcademy Campus', '61c0bd3fa258d58160adf446': 'Night before Christmas',
  '63932dabf4875ce94e96a803': 'Dance Floor', '65731d155e30374db2825d31': 'Yuletide Cottage', '647494d3547cfab9a2386aa2': 'Roller Coin Party Palace',
  '67dac187dd73b4043cd60489': 'Red Room', '693a9f708d7237033a02ffc1': 'Faculty Lounge', '69ef6cf59e4a87672a644296': 'Fishing Cabin',
}
const BUILT_IN: RoomAppearance[] = Object.entries(BUILT_IN_NAMES).map(([id, name]) => ({ id, name, folder: APPEARANCE_FOLDERS[id], price: null }))

export const APPEARANCES_ID = 'room_appearances'   // its row in event_data
const SPRITES = 'https://static.rollercoin.com/static/rooms/sprites'
/** tile i (0–11, row by row) of a room's background */
export const roomTileUrl = (folder: string, room: number, i: number) =>
  rcImg(`${SPRITES}/${folder}/${room === 1 ? 'room_pc' : 'room_else'}/${String(i + 1).padStart(2, '0')}.png`)
/** the market picture of an appearance */
export const appearancePreview = (id: string) => rcImg(`https://static.rollercoin.com/static/img/market/appearances/v2/large/${id}.png`)

type Obj = Record<string, any>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: any): string => (typeof v === 'string' ? v : isObj(v) ? String(v.en ?? '') : '')

/** RollerCoin's market offers for room appearances (market/offers?category=appearances) → the looks. */
export function parseAppearanceOffers(raw: string): RoomAppearance[] {
  const start = raw.search(/[[{]/)
  if (start < 0) throw new Error('No JSON found. Paste the whole response.')
  let json: any
  try { json = JSON.parse(raw.slice(start)) } catch { throw new Error('This is not valid JSON. Copy the whole Response.') }
  const offers: any[] = json?.data?.offers ?? json?.offers ?? (Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [])
  const out = new Map<string, RoomAppearance>()
  for (const o of offers.filter(isObj)) {
    for (const it of (Array.isArray(o.items) ? o.items : []).filter(isObj)) {
      if (it.item_type !== 'appearance') continue
      const id = String(it.item_id ?? it.data?._id ?? '')
      if (!id) continue
      const price = Number(o.price_info?.price)
      out.set(id, {
        id, name: text(it.data?.name) || text(o.title) || 'Room',
        folder: APPEARANCE_FOLDERS[id] ?? null,
        price: Number.isFinite(price) ? price / 1e6 : null,
        outOfStock: !!o.is_out_of_stock, notForSale: !!it.data?.is_not_for_sale,
      })
    }
  }
  if (!out.size) throw new Error('No room appearances found. Paste the market offers response for Appearances.')
  return [...out.values()]
}

/** saved appearances (admin), with the built-in ones as a base */
export function useRoomAppearances(): RoomAppearance[] {
  const [list, setList] = useState<RoomAppearance[]>(BUILT_IN)
  useEffect(() => {
    const use = (saved: RoomAppearance[] | undefined) => {
      if (!saved?.length) return
      const byId = new Map(BUILT_IN.map(a => [a.id, a]))
      for (const a of saved) byId.set(a.id, { ...byId.get(a.id), ...a, folder: a.folder ?? APPEARANCE_FOLDERS[a.id] ?? null })
      setList([...byId.values()])
    }
    if (LOCAL_ADMIN) { use(localRows<any>('event_data').find(r => r.id === APPEARANCES_ID)?.data?.appearances); return }
    supabase.from('event_data').select('data').eq('id', APPEARANCES_ID).maybeSingle()
      .then(({ data }) => use((data?.data as any)?.appearances), () => {})
  }, [])
  return list
}
