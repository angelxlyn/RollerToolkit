import type { AppId } from '../apps/registry'
import { pathForApp, appForSlug } from './appRoutes'
import SEO from './seoPages.json'

/**
 * What search engines show for each page: its title ("Earnings Calculator – RollerToolkit", also the tab,
 * link previews and the hidden heading),
 * its description, its one
 * address (canonical), and pages with nothing to search for kept out of results. Google reads the page after its
 * script runs, so setting these when a tool comes to the front is enough.
 */
// one list for the page itself and for the copies the build writes for search engines (scripts/prerender.mjs)
const SITE = SEO.site
export const HOME_DESCRIPTION = SEO.home.description
// keepRollerCoin: the title keeps "RollerCoin" (the Blog is RollerCoin's own, "Blog – RollerToolkit" would read as ours)
type PageInfo = { slug: string; title: string; description: string; noindex?: boolean; keepRollerCoin?: boolean }
const PAGES = SEO.pages as Partial<Record<AppId, PageInfo>>

/** a page's title: "RollerCoin Earnings Calculator" → "Earnings Calculator – RollerToolkit"; titles that already
 *  name the site ("About RollerToolkit") stay as they are. The same rule is in scripts/prerender.mjs */
export function pageTitle(page: PageInfo | undefined): string {
  if (!page) return SEO.home.title
  const { title } = page
  return title.includes('RollerToolkit') ? title : `${page.keepRollerCoin ? title : title.replace(/^RollerCoin\s+/, '')} – RollerToolkit`
}

function tag(selector: string, make: () => HTMLElement) {
  return (document.head.querySelector(selector) as HTMLElement | null) ?? document.head.appendChild(make())
}

/**
 * Windows that open by themselves at startup (the About window, a restored session) aren't the page that was asked
 * for: until the visitor clicks or types, the details stay those of the address that was loaded. Otherwise the home
 * page would tell search engines it's a copy of /about. After that they follow the window in front, like the address.
 */
let visitorActed = false
const loadedApp: AppId | null = typeof window === 'undefined' ? null : appForSlug(window.location.pathname.replace(/^\/+|\/+$/g, '')) ?? null
if (typeof window !== 'undefined') {
  const acted = () => { visitorActed = true }
  window.addEventListener('pointerdown', acted, { once: true, capture: true })
  window.addEventListener('keydown', acted, { once: true, capture: true })
}

export function setPageMeta(front: AppId | null) {
  const id = visitorActed ? front : loadedApp
  try {
    const desc = (id && PAGES[id]?.description) || HOME_DESCRIPTION
    document.title = pageTitle(id ? PAGES[id] : undefined)
    tag('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' })).setAttribute('content', desc)
    tag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' })).setAttribute('href', SITE + pathForApp(id))
    const robots = tag('meta[name="robots"]', () => Object.assign(document.createElement('meta'), { name: 'robots' }))
    robots.setAttribute('content', id && PAGES[id]?.noindex ? 'noindex' : 'index, follow')
  } catch { /* not in a browser */ }
}
