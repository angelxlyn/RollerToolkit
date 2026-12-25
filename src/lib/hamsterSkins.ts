import { rcImg } from './rcImage'

/**
 * Guess a hamster's level skins from its level 1 picture.
 *
 * RollerCoin's folder ids are MongoDB ids: 8 hex of time (seconds), 10 of machine/process, 6 of a counter
 * that goes up by one for every item made. A hamster's skins are made together, so from the level 1 skin's
 * id the others sit at fixed steps back on the counter (seen on Lord Hexron, Mamita and Banjo Walker):
 * level 10 −10, 20 −20, 30 −30, 40 −40, 50 −41. Newer hamsters (BB Smoke, Krampus) have level 50 at −91, so both are
 * tried, and if neither loads a wider range is searched for level 50 (only once 10–40 were found). The clock can tick
 * over a second between them, so the time part is tried as it is and a second or two earlier. A guess is only kept
 * once its picture loads.
 */

const LEVEL_STEPS: [level: number, backs: number[]][] = [[10, [10]], [20, [20]], [30, [30]], [40, [40]], [50, [41, 91]]]
/** where else level 50 may be, if neither usual step loads */
const LEVEL_50_RANGE = { from: 42, to: 160 }
const IDLE = /^(.*\/)([0-9a-f]{24})\/idle\.png(\?.*)?$/i

export type Skin = { level: number; image: string }

/** does this picture load (RollerCoin's pictures can be loaded, just not read, from another site) */
function loads(url: string, ms = 8000): Promise<boolean> {
  return new Promise(resolve => {
    const img = new Image()
    const timer = setTimeout(() => { img.src = ''; resolve(false) }, ms)
    img.onload = () => { clearTimeout(timer); resolve(img.naturalWidth > 0) }
    img.onerror = () => { clearTimeout(timer); resolve(false) }
    img.src = rcImg(url)
  })
}

/** the id `back` steps earlier on the counter, with its time part `secondsEarlier` seconds earlier */
function stepBack(id: string, back: number, secondsEarlier: number): string | null {
  const time = parseInt(id.slice(0, 8), 16) - secondsEarlier
  const counter = parseInt(id.slice(18), 16) - back
  if (time < 0 || counter < 0) return null
  return time.toString(16).padStart(8, '0') + id.slice(8, 18) + counter.toString(16).padStart(6, '0')
}

/**
 * The skins for levels 1–50 if every one of them can be found, else null (some hamsters keep one look
 * for every level; their level 1 picture is used for all).
 */
export async function guessSkins(idleUrl: string | null | undefined): Promise<Skin[] | null> {
  const m = idleUrl?.match(IDLE)
  if (!m) return null
  const [, folder, id] = m
  const found: Skin[] = [{ level: 1, image: `${folder}${id}/idle.png` }]
  const tryBack = async (back: number): Promise<string | null> => {
    // the same item a second or two earlier on the clock: all three at once, the first that loads wins
    const urls = [0, 1, 2].map(earlier => stepBack(id.toLowerCase(), back, earlier)).filter((g): g is string => !!g)
      .map(guess => `${folder}${guess}/idle.png`)
    const ok = await Promise.all(urls.map(url => loads(url)))
    return urls[ok.indexOf(true)] ?? null
  }
  for (const [level, backs] of LEVEL_STEPS) {
    let hit: string | null = null
    for (const back of backs) { hit = await tryBack(back); if (hit) break }
    if (!hit && level === 50) {
      for (let back = LEVEL_50_RANGE.from; back <= LEVEL_50_RANGE.to && !hit; back++) if (!backs.includes(back)) hit = await tryBack(back)
    }
    if (!hit) return null
    found.push({ level, image: hit })
  }
  return found
}

/** a hamster that has a level 1 picture but not its other skins yet */
/** a hamster that starts at level 50 or later (like Hamageddon) has no earlier looks to find: its picture is its skin */
export const needsSkins = (h: { image?: string | null; skins?: Skin[]; baseLevel?: number | null }) =>
  !!h.image && IDLE.test(h.image) && (h.skins?.length ?? 0) < 2 && (h.baseLevel ?? 1) < 50
