import { useEffect, useState } from 'react'
import type { FreonData } from '../../../lib/rcFreon'
import { rcImg } from '../../../lib/rcImage'

/** RollerCoin's freon pictures saved in src/assets/freon/ (background.png: the dark pattern behind the event) */
const FREON_FILES = Object.fromEntries(Object.entries(import.meta.glob('../../../assets/freon/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
  .map(([path, url]) => [path.split('/').pop()!.replace(/\.\w+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_'), url]))
export const freonFile = (name: string) => FREON_FILES[name.toLowerCase().replace(/[^a-z0-9]+/g, '_')] ?? null
export const FREON_BACKGROUND = freonFile('background') ?? freonFile('freon_background') ?? freonFile('pattern')

/** a station strip is frames of 180 × 130 side by side (29 of them: the tank filling up) */
const FRAME_W = 180, FRAME_H = 130

/** one cooling station, playing its fill animation; as big as fits (a quarter of the width at most) */
function Station({ url, height, delay }: { url: string; height: number; delay: number }) {
  const [frames, setFrames] = useState<number | null>(null)
  useEffect(() => {
    const img = new Image()
    img.onload = () => setFrames(Math.max(1, Math.round(img.naturalWidth / (img.naturalHeight * FRAME_W / FRAME_H))))
    img.src = url
  }, [url])
  const box = { width: `min(${Math.round(height * FRAME_W / FRAME_H)}px, 24%)`, aspectRatio: `${FRAME_W} / ${FRAME_H}` }
  if (!frames) return <span className="shrink-0" style={box} />
  return (
    <span className="shrink-0" style={{
      ...box, backgroundImage: `url("${url}")`, backgroundSize: `${frames * 100}% 100%`, backgroundRepeat: 'no-repeat',
      imageRendering: 'pixelated', // alternate: the tank fills up, then empties back down (no jump back to the first frame)
      animation: `freon-fill ${frames * 0.09}s steps(${frames}, jump-none) ${delay}s infinite alternate`,
    }} />
  )
}

/**
 * The Freon event's card banner: the cooling system's stations (levels I–IV) filling with freon, side by side,
 * on the freon pattern, like RollerCoin's freon banner without its case.
 */
export default function FreonBanner({ data, height = 96 }: { data: FreonData; height?: number }) {
  // through our own image proxy: Brave's shields block pictures from RollerCoin's host
  const stations = (data.levels ?? []).map(l => l.station).filter((s): s is string => !!s).map(rcImg)
  return (
    <div className="flex items-end justify-center gap-[1%] overflow-hidden bg-[#1c1b2e] pb-1"
      style={{ height, ...(FREON_BACKGROUND ? { backgroundImage: `url("${FREON_BACKGROUND}")`, backgroundSize: '96px', imageRendering: 'pixelated' } : {}) }}>
      <style>{'@keyframes freon-fill { from { background-position-x: 0% } to { background-position-x: 100% } }'}</style>
      {stations.map((url, i) => <Station key={url} url={url} height={height - 8} delay={i * 0.35} />)}
    </div>
  )
}
