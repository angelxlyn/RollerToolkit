import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { devApi } from './vite.dev-api'

export default defineConfig({
  // devApi: runs the /api functions during `npm run dev` (fetch by name etc.)
  plugins: [react(), devApi()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // never inline small pictures as data: addresses (opening one in a new tab showed "Not secure")
    assetsInlineLimit: 0,
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          motion: ['framer-motion'],
        },
      },
    },
  },
})
