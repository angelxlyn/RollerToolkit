import type { AppId } from '../apps/registry'
import { pathForApp } from './appRoutes'
import SEO from './seoPages.json'

/**
 * What search engines show for each page: its description (the title stays "RollerToolkit" everywhere), its one
 * address (canonical), and pages with nothing to search for kept out of results. Google reads the page after its
 * script runs, so setting these when a tool comes to the front is enough.
 */
// one list for the page itself and for the copies the build writes for search engines (scripts/prerender.mjs)
const SITE = SEO.site
export const HOME_DESCRIPTION = SEO.home.description
type PageInfo = { slug: string; title: string; description: string; noindex?: boolean }
const PAGES = SEO.pages as Partial<Record<AppId, PageInfo>>

function tag(selector: string, make: () => HTMLElement) {
  return (document.head.querySelector(selector) as HTMLElement | null) ?? document.head.appendChild(make())
}

export function setPageMeta(id: AppId | null) {
  try {
    const desc = (id && PAGES[id]?.description) || HOME_DESCRIPTION
    tag('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' })).setAttribute('content', desc)
    tag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' })).setAttribute('href', SITE + pathForApp(id))
    const robots = tag('meta[name="robots"]', () => Object.assign(document.createElement('meta'), { name: 'robots' }))
    robots.setAttribute('content', id && PAGES[id]?.noindex ? 'noindex' : 'index, follow')
  } catch { /* not in a browser */ }
}
