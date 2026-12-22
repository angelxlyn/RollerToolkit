import fs from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { loadEnv, type Plugin, type ViteDevServer } from 'vite'

/**
 * Runs the Vercel functions in /api during `npm run dev`, so features like
 * "fetch by RollerCoin name" work locally before deploying.
 *
 * /api/rollercoin/user?username=x  →  default export of api/rollercoin/user.ts, called with
 * a small Vercel-style req/res (req.query, req.body, res.status().json()).
 * Dev server only: the live site still uses Vercel's real functions.
 */
export function devApi(): Plugin {
  return {
    name: 'rollertoolkit-dev-api',
    apply: 'serve',
    configureServer(server) {
      // Functions read secrets from process.env (e.g. .env.local), like on Vercel
      const env = loadEnv(server.config.mode, server.config.root, '')
      for (const [k, v] of Object.entries(env)) if (process.env[k] === undefined) process.env[k] = v

      server.middlewares.use(async (req, res, next) => {
        let url = new URL(req.url ?? '/', 'http://localhost')
        // the short picture addresses, rewritten as vercel.json does on the live site
        const short = url.pathname.match(/^\/img\/(.+)$/) ?? url.pathname.match(/^\/rc\/([^/]+)\/(.+)$/)
        if (short) {
          const [src, p] = short.length === 2 ? ['img', short[1]] : [short[1], short[2]]
          const q = new URLSearchParams(url.search); q.set('src', src); q.set('p', p)
          url = new URL(`/api/rc-img?${q}`, 'http://localhost')
        }
        if (!url.pathname.startsWith('/api/')) return next()
        const file = path.join(server.config.root, `${url.pathname.replace(/\/+$/, '')}.ts`)
        // files starting with _ are shared helpers, not endpoints (same rule as Vercel)
        if (!file.startsWith(path.join(server.config.root, 'api')) || path.basename(file).startsWith('_') || !fs.existsSync(file)) return next()
        try {
          await runFunction(server, file, req, res, url)
        } catch (err) {
          server.config.logger.error(`[dev-api] ${url.pathname}: ${err instanceof Error ? err.stack : err}`)
          if (!res.headersSent) {
            res.statusCode = 500
            res.setHeader('Content-Type', 'application/json')
          }
          res.end(JSON.stringify({ error: 'Local function failed: see the terminal running npm run dev.' }))
        }
      })
    },
  }
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  if (req.method === 'GET' || req.method === 'HEAD') return undefined
  const chunks: Buffer[] = []
  await new Promise<void>((resolve, reject) => {
    req.on('data', (c: Buffer | string) => chunks.push(typeof c === 'string' ? Buffer.from(c) : c))
    req.on('end', () => resolve())
    req.on('error', reject)
  })
  const raw = Buffer.concat(chunks).toString('utf8')
  if (!raw) return undefined
  if (String(req.headers['content-type'] ?? '').includes('application/json')) {
    try { return JSON.parse(raw) } catch { return raw }
  }
  return raw
}

async function runFunction(server: ViteDevServer, file: string, req: IncomingMessage, res: ServerResponse, url: URL) {
  // ssrLoadModule compiles the TypeScript and picks up edits without a restart
  const mod = await server.ssrLoadModule(file)
  const handler = mod.default as (req: unknown, res: unknown) => unknown
  if (typeof handler !== 'function') throw new Error(`${path.basename(file)} has no default export`)

  const query: Record<string, string | string[]> = {}
  url.searchParams.forEach((v, k) => {
    const prev = query[k]
    query[k] = prev === undefined ? v : Array.isArray(prev) ? prev.concat(v) : [prev, v]
  })
  const vreq = Object.assign(req, { query, body: await readBody(req), cookies: {} })
  const vres = Object.assign(res, {
    status(code: number) { res.statusCode = code; return vres },
    json(body: unknown) {
      if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8')
      res.end(JSON.stringify(body))
      return vres
    },
    send(body: unknown) {
      if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) return vres.json(body)
      res.end(body as string | Buffer)
      return vres
    },
  })
  await handler(vreq, vres)
}
