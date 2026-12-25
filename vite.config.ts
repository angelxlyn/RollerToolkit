import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'
import { devApi } from './vite.dev-api.ts'

// this build's version: the commit Vercel builds from, or the build time. The site compares it with
// /version.json to tell visitors when a newer version is live (src/lib/updateCheck.ts)
const APP_VERSION = process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || String(Date.now())
const versionFile = (): Plugin => ({
  name: 'rollertoolkit-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: APP_VERSION }) })
  },
})

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  // devApi: runs the /api functions during `npm run dev` (fetch by name etc.)
  plugins: [react(), devApi(), versionFile()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 5173,
    // the RollerCoin blog's feed through this site's own address, as vercel.json does on the live site
    proxy: {
      '/rc-blog': { target: 'https://rollercoin.com', changeOrigin: true, rewrite: p => p.replace(/^\/rc-blog/, '/blog/wp-json/wp/v2') },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // never inline small pictures as data: addresses (opening one in a new tab showed "Not secure")
    assetsInlineLimit: 0,
    // the big libraries in chunks of their own, so they stay cached between releases
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'motion', test: /node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/ },
          ],
        },
      },
    },
  },
})
