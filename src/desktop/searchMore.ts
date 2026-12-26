import { supabase } from '../lib/supabase'
import { RC } from '../lib/utils'
import { rcImgOpt } from '../lib/rcImage'
import { safeRcLink } from '../lib/safeLink'

/**
 * The taskbar search beyond app names: miners, hamsters and RollerCoin blog posts. Nothing loads until someone types;
 * miners are asked from the database by name (a few rows, not the whole 3 MB list), hamsters are loaded once per
 * visit (a small list), and blog posts are asked from the blog's own search.
 */
export type MoreResult =
  | { kind: 'miner'; id: string; title: string; icon: string | null; merges?: boolean }
  /** a miner's merges: what's kept in Recent after its Merges button was used */
  | { kind: 'merge'; id: string; title: string; icon: string | null }
  | { kind: 'hamster'; id: string; title: string; icon: string | null }
  | { kind: 'post'; id: string; title: string; link: string }

export const PER_GROUP = 5

// "%" and "_" mean "anything" in a database name search: typed ones are meant literally
const likeText = (s: string) => s.replace(/[\\%_]/g, m => `\\${m}`)

/** matching miners (opened in Miner Collection); one that can be merged also gets a Merges button */
async function findMiners(q: string): Promise<MoreResult[]> {
  const { data, error } = await supabase.from('miners').select('id, name, recipes').is('deleted_at', null)
    .ilike('name', `%${likeText(q)}%`).order('name').limit(PER_GROUP)
  if (error) return []
  return ((data ?? []) as { id: string; name: string; recipes: Record<string, unknown> | null }[]).map(m => ({
    kind: 'miner' as const, id: m.id, title: m.name, icon: RC.minerImage(m.id), merges: Object.keys(m.recipes ?? {}).length > 0,
  }))
}

let hamsters: Promise<{ id: string; name: string; image: string | null }[]> | null = null
async function findHamsters(q: string): Promise<MoreResult[]> {
  hamsters ??= import('../lib/hamsterStore').then(m => m.loadHamsterDb())
    .then(db => Object.values(db.hamsters).map(h => ({ id: h.id, name: h.name, image: h.image })))
    .catch(() => { hamsters = null; return [] })
  const s = q.toLowerCase()
  return (await hamsters).filter(h => h.name?.toLowerCase().includes(s))
    .sort((a, b) => a.name.localeCompare(b.name)).slice(0, PER_GROUP)
    .map(h => ({ kind: 'hamster' as const, id: h.id, title: h.name, icon: rcImgOpt(h.image) }))
}

// WordPress sends titles as HTML ("&amp;", "&#8217;")
const plain = (html: string) => new DOMParser().parseFromString(html, 'text/html').documentElement.textContent?.trim() ?? ''
async function findPosts(q: string, signal: AbortSignal): Promise<MoreResult[]> {
  // the blog through this site's own address (vercel.json /rc-blog, as in the Blog app). Its search also looks inside
  // the posts, so only posts with the words in their title are kept (as the Blog app searches), newest first
  const r = await fetch(`/rc-blog/posts?search=${encodeURIComponent(q)}&per_page=40&_fields=id,title,link`, { signal })
  if (!r.ok) return []
  const rows = await r.json() as { id: number; title: { rendered: string }; link: string }[]
  const s = q.toLowerCase()
  return rows.flatMap(p => {
    const link = safeRcLink(p.link)   // only RollerCoin's own https pages are opened
    return link ? [{ kind: 'post' as const, id: String(p.id), title: plain(p.title.rendered), link }] : []
  }).filter(p => p.title.toLowerCase().includes(s)).slice(0, PER_GROUP)
}

/** every group's matches for a search (a group that fails just comes back empty) */
export async function searchMore(q: string, signal: AbortSignal) {
  const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[])
  const [miners, hams, posts] = await Promise.all([safe(findMiners(q)), safe(findHamsters(q)), safe(findPosts(q, signal))])
  return { miners, hamsters: hams, posts }
}
