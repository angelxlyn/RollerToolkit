// After `vite build`: a copy of dist/index.html for each tool's address (dist/earnings/index.html…) with that tool's
// description, canonical address, link preview text and plain-text heading already in the page. Crawlers that don't
// run JavaScript (Bing, Discord / Facebook / X previews, AI crawlers) then see the right page; visitors get the same
// app, which sets the same things itself. The tab title stays "RollerToolkit". Pages listed in src/lib/seoPages.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = resolve(root, process.argv[2] || 'dist')
const seo = JSON.parse(readFileSync(join(root, 'src/lib/seoPages.json'), 'utf8'))
const base = readFileSync(join(dist, 'index.html'), 'utf8')
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function setAttr(html, selector, attr, value) {
  // the tag whose `selector` (e.g. property="og:title") matches: replace its `attr` value
  const re = new RegExp(`(<(?:meta|link)\\b[^>]*${selector}[^>]*?\\b${attr}=")[^"]*(")`)
  const re2 = new RegExp(`(<(?:meta|link)\\b[^>]*?\\b${attr}=")[^"]*("[^>]*${selector})`)
  if (re.test(html)) return html.replace(re, `$1${value}$2`)
  if (re2.test(html)) return html.replace(re2, `$1${value}$2`)
  throw new Error(`prerender: no tag with ${selector} in index.html`)
}

let count = 0
for (const page of Object.values(seo.pages)) {
  const url = `${seo.site}/${page.slug}`
  // app name first: "RollerToolkit – RollerCoin Room Simulator & Optimizer" (titles that already name it stay as they are)
  // link previews: shorter, without "RollerCoin" ("RollerToolkit – Room Simulator & Optimizer"); the hidden heading keeps
  // the full name, which is what people search for ("RollerToolkit – RollerCoin Room Simulator & Optimizer")
  const named = t => esc(t.includes('RollerToolkit') ? t : `RollerToolkit – ${t}`)
  const title = named(page.title.replace(/^RollerCoin\s+/, '')), heading = named(page.title), desc = esc(page.description)
  let html = base
  html = setAttr(html, 'name="description"', 'content', desc)
  html = setAttr(html, 'rel="canonical"', 'href', url)
  html = setAttr(html, 'property="og:title"', 'content', title)
  html = setAttr(html, 'property="og:description"', 'content', desc)
  html = setAttr(html, 'property="og:url"', 'content', url)
  html = setAttr(html, 'name="twitter:title"', 'content', title)
  html = setAttr(html, 'name="twitter:description"', 'content', desc)
  if (page.noindex) html = html.replace('<link rel="canonical"', '<meta name="robots" content="noindex" />\n  <link rel="canonical"')
  // the page's hidden main heading: this tool's name
  html = html.replace(/(<h1 data-seo-h1[^>]*>)[\s\S]*?(<\/h1>)/, `$1${heading}$2`)
  // the plain-text part: this page's name and description first, then the list of every tool as before
  html = html.replace(/<h2>[\s\S]*?<\/h2>\s*<p>[\s\S]*?<\/p>/, `<h2>${esc(page.title)}</h2>\n    <p>${desc} RollerToolkit needs JavaScript turned on.</p>`)
  mkdirSync(join(dist, page.slug), { recursive: true })
  writeFileSync(join(dist, page.slug, 'index.html'), html)
  count++
}
console.log(`prerender: ${count} pages written`)
