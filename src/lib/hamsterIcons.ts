import { rcImg } from './rcImage'

// Hamster icons: ours in src/assets/hamsters/<name>.(png|webp|svg|gif), else RollerCoin's copy.
const LOCAL: Record<string, string> = Object.fromEntries(
  Object.entries(import.meta.glob('../assets/hamsters/*.{png,webp,svg,gif}', { eager: true, import: 'default' }) as Record<string, string>)
    .map(([path, url]) => [path.split('/').pop()!.replace(/\.[^.]+$/, ''), url]),
)

/** the icon for a stat, ability code, ultimate or "ability_builder" / "hamster_set" */
export function hamsterIconUrl(name: string): string {
  return LOCAL[name] ?? rcImg(`https://rollercoin.com/static/img/expeditions/${name}.png?v=1.0.0`)
}

/** true when the icon is one of ours (it can't fail to load) */
export const hasLocalHamsterIcon = (name: string) => name in LOCAL
