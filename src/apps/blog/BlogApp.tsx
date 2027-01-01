import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, X, ExternalLink, RefreshCw } from 'lucide-react'
import { rcImg } from '../../lib/rcImage'
import { cn } from '../../lib/utils'
import { Spinner } from '../../components/ui/Spinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { Button } from '../../components/ui/Button'
import { Pager } from '../../components/Pager'
import { safeRcLink } from '../../lib/safeLink'

/**
 * RollerCoin's blog, as one list you can search by title and filter by category.
 * The posts come straight from the blog's public WordPress feed (rollercoin.com/blog/wp-json): titles, dates,
 * categories and cover pictures only. Each post opens on RollerCoin's own site, so nothing of theirs is copied here.
 * The list is kept in this browser and refreshed when it's older than half an hour.
 */

// RollerCoin's blog feed through this site's own address (vercel.json passes /rc-blog/… on to it): browsers with
// Brave Shields or a blocker refused the request to rollercoin.com itself ("Failed to fetch")
const API = '/rc-blog'
const LS_BLOG = 'rollertoolkit_blog'
const FRESH_MS = 30 * 60 * 1000
const PER_PAGE = 24     // fills whole rows of 2, 3 or 4 cards

export interface BlogPost { id: number; date: string; link: string; title: string; cats: number[]; img: string | null }
interface BlogCache { at: number; posts: BlogPost[]; cats: Record<number, string> }

// WordPress sends titles as HTML ("&amp;", "&#8217;"): turn them into plain text
const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').documentElement.textContent?.trim() ?? ''

const readCache = (): BlogCache | null => { try { return JSON.parse(localStorage.getItem(LS_BLOG) ?? 'null') } catch { return null } }

const getJson = async (url: string) => {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`RollerCoin's blog answered ${r.status}`)
  return { data: await r.json(), pages: Number(r.headers.get('x-wp-totalpages')) || 1 }
}

/**
 * every post (100 a page), the category names, and each post's cover picture. onPosts: the list as soon as the posts
 * and categories are in (the covers come a moment later), so a first visit shows something sooner
 */
export async function fetchBlog(onPosts?: (partial: BlogCache) => void): Promise<BlogCache> {
  const fields = '_fields=id,date,link,title,categories,featured_media'
  const first = await getJson(`${API}/posts?per_page=100&page=1&${fields}`)
  const rest = await Promise.all(Array.from({ length: Math.max(0, first.pages - 1) }, (_, i) => getJson(`${API}/posts?per_page=100&page=${i + 2}&${fields}`)))
  const raw: { id: number; date: string; link: string; title: { rendered: string }; categories: number[]; featured_media: number }[] =
    [first, ...rest].flatMap(p => p.data)
  // the cover pictures' addresses, 100 at a time, all batches side by side
  const ids = [...new Set(raw.map(p => p.featured_media).filter(Boolean))]
  const mediaP = Promise.all(Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
    getJson(`${API}/media?per_page=100&include=${ids.slice(i * 100, i * 100 + 100).join(',')}&_fields=id,source_url`)))
    .then(batches => new Map(batches.flatMap(b => (b.data as { id: number; source_url: string }[]).map(m => [m.id, m.source_url] as const))))
  const { data: catList } = await getJson(`${API}/categories?per_page=100&_fields=id,name`)
  const cats: Record<number, string> = {}
  for (const c of catList as { id: number; name: string }[]) cats[c.id] = plain(c.name)
  const build = (media: Map<number, string>) => raw.map(p => ({
    id: p.id, date: p.date, link: safeRcLink(p.link) ?? 'https://rollercoin.com/blog', title: plain(p.title.rendered), cats: p.categories ?? [],
    img: media.get(p.featured_media) ?? null,
  })).sort((a, b) => b.date.localeCompare(a.date))
  const at = Date.now()
  onPosts?.({ at, posts: build(new Map()), cats })
  return { at, posts: build(await mediaP), cats }
}

/** the cached list straight away, refreshed in the background when it's old */
function useBlog() {
  const [data, setData] = useState<BlogCache | null>(readCache)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const load = async () => {
    setLoading(true); setError(null)
    try {
      // a first visit (nothing saved yet): the posts at once, their covers when they're in
      const fresh = await fetchBlog(data ? undefined : partial => setData(partial))
      setData(fresh)
      try { localStorage.setItem(LS_BLOG, JSON.stringify(fresh)) } catch { /* storage full: keep it for this visit */ }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach RollerCoin\'s blog.')
    } finally { setLoading(false) }
  }
  useEffect(() => { if (!data || Date.now() - data.at > FRESH_MS) load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return { data, loading, error, reload: load }
}

const dateLabel = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

export default function BlogApp() {
  const { data, loading, error, reload } = useBlog()
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<number | null>(null)
  const [range, setRange] = useState({ start: 0, end: PER_PAGE })   // which posts are on screen
  // "more" after Load more is clicked, "pages" after a page number; until then both are offered
  const [paging, setPaging] = useState<'' | 'more' | 'pages'>('')
  // a new search or category starts again at the top
  useEffect(() => { setRange({ start: 0, end: PER_PAGE }); setPaging('') }, [query, cat])
  const top = useRef<HTMLDivElement>(null)
  // the category row: whether there's more to scroll to on either side (for the fade)
  const chipRow = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })
  const fade = () => {
    const el = chipRow.current
    if (!el) return
    const next = { left: el.scrollLeft > 2, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 }
    setMore(m => (m.left === next.left && m.right === next.right ? m : next))
  }
  useEffect(() => {
    const el = chipRow.current
    if (!el) return
    const ro = new ResizeObserver(fade)
    ro.observe(el)
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      e.preventDefault(); el.scrollLeft += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { ro.disconnect(); el.removeEventListener('wheel', onWheel) }
  })

  const catName = (p: BlogPost) => p.cats.map(c => data?.cats[c]).find(n => n && n !== 'Uncategorized') ?? ''
  // the categories that have posts, the biggest first
  const catChips = useMemo(() => {
    if (!data) return []
    const count = new Map<number, number>()
    for (const p of data.posts) for (const c of p.cats) count.set(c, (count.get(c) ?? 0) + 1)
    return [...count].filter(([c]) => data.cats[c] && data.cats[c] !== 'Uncategorized').sort((a, b) => b[1] - a[1])
  }, [data])
  // every word typed has to be in the title, in any order
  const shown = useMemo(() => {
    if (!data) return []
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return data.posts.filter(p => (cat == null || p.cats.includes(cat)) && words.every(w => p.title.toLowerCase().includes(w)))
  }, [data, query, cat])

  const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE))
  const end = Math.min(range.end, shown.length)
  const onPage = shown.slice(range.start, end)
  const firstPage = Math.floor(range.start / PER_PAGE) + 1, lastPage = Math.max(firstPage, Math.ceil(end / PER_PAGE))
  const goPage = (p: number) => {
    const s = (Math.min(Math.max(1, p), pages) - 1) * PER_PAGE
    setRange({ start: s, end: s + PER_PAGE }); setPaging('pages')
    top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }

  if (!data && loading) return <div className="flex justify-center py-24"><Spinner size="xl" label="Loading RollerCoin's blog..." /></div>
  if (!data && error) return <ErrorState title="Could not load the blog" message={error} onRetry={reload} />
  if (!data) return null

  return (
    <div ref={top} className="mx-auto max-w-7xl scroll-mt-4 space-y-4 px-1 sm:px-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search post titles…"
            className="w-full rounded-xl border border-slate-700 bg-tint-0f0b17 py-2.5 pl-10 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-purple-500 focus:outline-none" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>}
        </div>
        <button type="button" onClick={reload} disabled={loading} title="Check for new posts"
          className="grid h-10 w-10 place-items-center rounded-xl border border-slate-700 text-slate-300 hover:text-white disabled:opacity-50">
          <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
        </button>
      </div>

      {/* categories: one at a time, tap again for all. One row; on a narrow screen it scrolls sideways
          (a mouse wheel scrolls it too), fading at the edge while there's more to see */}
      <div ref={chipRow} onScroll={fade} className={cn('flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden',
        more.right && more.left ? '[mask-image:linear-gradient(to_right,transparent,black_8%,black_88%,transparent)]'
          : more.right ? '[mask-image:linear-gradient(to_right,black_88%,transparent)]'
          : more.left ? '[mask-image:linear-gradient(to_right,transparent,black_8%)]' : '')}>
        <button type="button" onClick={() => setCat(null)} aria-pressed={cat == null}
          className={cn('shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition', cat == null ? 'border-purple-400/60 bg-purple-500/15 text-white' : 'border-slate-800 text-slate-400 hover:text-white')}>
          All <span className="text-slate-500">{data.posts.length}</span>
        </button>
        {catChips.map(([c, n]) => (
          <button key={c} type="button" onClick={() => setCat(cat === c ? null : c)} aria-pressed={cat === c}
            className={cn('shrink-0 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-semibold transition', cat === c ? 'border-purple-400/60 bg-purple-500/15 text-white' : 'border-slate-800 text-slate-400 hover:text-white')}>
            {data.cats[c]} <span className="text-slate-500">{n}</span>
          </button>
        ))}
      </div>

      {error && <p className="text-xs text-amber-300/90">Couldn't check for new posts ({error}). Showing the list from {dateLabel(new Date(data.at).toISOString())}.</p>}

      {shown.length === 0 ? (
        <p className="py-12 text-center text-sm text-slate-400">No post titles match "{query}".</p>
      ) : (
        <>
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(285px,1fr))]">
          {onPage.map(p => {
            const name = catName(p)
            return (
              <a key={p.id} href={safeRcLink(p.link) ?? 'https://rollercoin.com/blog'} target="_blank" rel="noopener noreferrer" title={`${p.title} (opens on RollerCoin)`}
                className="group flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-tint-0c0814 transition hover:border-purple-400/50">
                <div className="aspect-[2/1] overflow-hidden bg-slate-900">
                  {p.img && <img src={rcImg(p.img)} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.03]" />}
                </div>
                <div className="flex flex-1 flex-col gap-1.5 p-3.5">
                  <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-wide">
                    {name && <span className="text-purple-300">{name}</span>}
                    <span className="ml-auto font-normal normal-case tracking-normal text-slate-500">{dateLabel(p.date)}</span>
                  </div>
                  <h3 className="text-[15px] font-semibold leading-snug text-white">{p.title}</h3>
                  <span className="mt-auto inline-flex items-center gap-1 pt-1 text-[11px] text-slate-500 group-hover:text-purple-300">Read on RollerCoin<ExternalLink className="h-3 w-3" /></span>
                </div>
              </a>
            )
          })}
        </div>
        {/* under the last row, like the Miner Collection: load the next 24, or jump to a page */}
        <div className="flex flex-col items-center gap-3 pt-2 pb-4">
          <span className="text-xs text-slate-500">Showing {(range.start + 1).toLocaleString()}–{end.toLocaleString()} of {shown.length.toLocaleString()}</span>
          {end < shown.length && paging !== 'pages' && (
            <Button variant="secondary" size="sm" onClick={() => { setRange(r => ({ ...r, end: r.end + PER_PAGE })); setPaging('more') }}>Load more</Button>
          )}
          {pages > 1 && paging !== 'more' && <Pager first={firstPage} last={lastPage} pages={pages} onPage={goPage} />}
        </div>
        </>
      )}
    </div>
  )
}
