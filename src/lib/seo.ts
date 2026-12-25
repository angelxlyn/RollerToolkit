import type { AppId } from '../apps/registry'
import { pathForApp } from './appRoutes'

/**
 * What search engines show for each page: its description (the title stays "RollerToolkit" everywhere), its one
 * address (canonical), and pages with nothing to search for kept out of results. Google reads the page after its
 * script runs, so setting these when a tool comes to the front is enough.
 */
const SITE = 'https://rollertoolkit.vercel.app'
export const HOME_DESCRIPTION = 'Free tools for RollerCoin players: calculate your daily, weekly and monthly earnings for every coin and league with live block rewards, optimize your room, browse every miner, and plan merges.'

const DESCRIPTIONS: Partial<Record<AppId, string>> = {
  earnings: 'See how much you earn per block, day, week and month for every coin in your league, using live block rewards and network power. Fetch your stats with your username.',
  simulator: 'Paste your inventory to see your total power, try layouts across your rooms and racks, and find the setup that keeps you in your target league.',
  merge: 'Plan part and miner merges from Common to Unreal: compare crafting with marketplace prices and see what every merge needs and costs, with your Forge discount.',
  miners: 'Browse every RollerCoin miner with its power, bonus and rarities, including the newest releases.',
  hamsters: "Check your hamsters' survival chance for each expedition and compare stats, rewards and difficulty.",
  events: 'Current and past RollerCoin events (races, puzzles, progression and voting) with their rewards, tasks and timelines.',
  achievements: 'Every RollerCoin achievement and what it takes to complete it.',
  season_pass: 'Every level of the current RollerCoin Season Pass, with free and gold pass rewards and totals.',
  blog: 'Every RollerCoin blog post in one list, searchable by title and category.',
  welcome: 'Who made RollerToolkit, how to send feedback and where to follow updates.',
}
/** nothing to search for here */
const NOINDEX: AppId[] = ['support', 'personalize']

function tag(selector: string, make: () => HTMLElement) {
  return (document.head.querySelector(selector) as HTMLElement | null) ?? document.head.appendChild(make())
}

export function setPageMeta(id: AppId | null) {
  try {
    const desc = (id && DESCRIPTIONS[id]) || HOME_DESCRIPTION
    tag('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' })).setAttribute('content', desc)
    tag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' })).setAttribute('href', SITE + pathForApp(id))
    const robots = tag('meta[name="robots"]', () => Object.assign(document.createElement('meta'), { name: 'robots' }))
    robots.setAttribute('content', id && NOINDEX.includes(id) ? 'noindex' : 'index, follow')
  } catch { /* not in a browser */ }
}
