// After `vite build`: a copy of dist/index.html for each tool's address (dist/earnings/index.html…) with that tool's
// description, canonical address, link preview text and plain-text heading already in the page. Crawlers that don't
// run JavaScript (Bing, Discord / Facebook / X previews, AI crawlers) then see the right page; visitors get the same
// app, which sets the same things itself, the page title too. Pages listed in src/lib/seoPages.json.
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

// the page title (search results and the tab), the same rule as pageTitle() in src/lib/seo.ts:
// "RollerCoin Earnings Calculator" → "Earnings Calculator – RollerToolkit"; "About RollerToolkit" stays as it is
// (keepRollerCoin: the Blog keeps it, "RollerCoin Blog – RollerToolkit")
const pageTitle = p => p.title.includes('RollerToolkit') ? p.title : `${p.keepRollerCoin ? p.title : p.title.replace(/^RollerCoin\s+/, '')} – RollerToolkit`

// the readable part of a page, inside #root (the app replaces it when it starts): its name, what it does, then links to
// every other tool. What search engines read as the page, and what shows without JavaScript
const TOOLS = Object.values(seo.pages).filter(p => !p.noindex)
const pageText = (heading, desc, details = [], slug = null) => `<main data-seo-page style="max-width:760px;margin:48px auto;padding:0 20px;font:16px/1.6 system-ui,-apple-system,Segoe UI,sans-serif;color:#cbd5e1">
      <h2 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#fff">${esc(heading)}</h2>
${(details.length ? details : [desc]).map(d => `      <p>${esc(d)}</p>`).join('\n')}
      <h3 style="margin:28px 0 8px;font-size:18px;color:#fff">${slug ? 'More RollerCoin tools' : 'The tools'}</h3>
      <ul>
${TOOLS.filter(t => t.slug !== slug).map(t => `        <li><a href="/${t.slug}" style="color:#c4b5fd">${esc(t.title)}</a>${t.short ? `: ${esc(t.short)}` : ''}</li>`).join('\n')}
      </ul>
      ${slug ? '<p><a href="/" style="color:#c4b5fd">RollerToolkit home</a></p>' : ''}
    </main>`
const fillRoot = (html, text) => {
  if (!html.includes('<div id="root"></div>')) throw new Error('prerender: no empty #root in index.html')
  return html.replace('<div id="root"></div>', `<div id="root">\n    ${text}\n  </div>`)
}

let count = 0
for (const page of Object.values(seo.pages)) {
  const url = `${seo.site}/${page.slug}`
  // the title for the tab, search results and link previews ("Earnings Calculator – RollerToolkit"); the hidden heading
  // keeps "RollerCoin" in it, what people search for ("RollerCoin Earnings Calculator – RollerToolkit")
  const title = esc(pageTitle(page)), desc = esc(page.description)
  const heading = esc(page.title.includes('RollerToolkit') ? page.title : `${page.title} – RollerToolkit`)
  let html = base
  if (!/<title>[\s\S]*?<\/title>/.test(html)) throw new Error('prerender: no <title> in index.html')
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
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
  // the readable part: this tool's name, what it does, and links to the others
  html = fillRoot(html, pageText(page.title, page.description, page.details, page.slug))
  mkdirSync(join(dist, page.slug), { recursive: true })
  writeFileSync(join(dist, page.slug, 'index.html'), html)
  count++
}
// the home page: the same, about the whole site
writeFileSync(join(dist, 'index.html'), fillRoot(base, pageText(seo.home.title, seo.home.description, seo.home.details)))
console.log(`prerender: ${count} pages and the home page written`)
