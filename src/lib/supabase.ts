import { createClient, processLock } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing Supabase environment variables. Check your .env.local file.')
}

const isBrowser = typeof window !== 'undefined'

if (isBrowser) {
  try {
    // Get or generate a tab ID in sessionStorage (persists across reloads, but cleared when tab/browser is closed)
    let tabId = sessionStorage.getItem('admin_tab_id')
    const now = Date.now()
    const TIMEOUT_MS = 45000 // 45 seconds tolerance for active tabs

    if (!tabId) {
      // Brand new tab or browser session. Check if any other tab has been active recently
      const storedTabs = localStorage.getItem('active_admin_tabs')
      let hasActiveTabs = false

      if (storedTabs) {
        try {
          const tabs = JSON.parse(storedTabs) as Record<string, number>
          for (const [id, lastSeen] of Object.entries(tabs)) {
            if (now - lastSeen < TIMEOUT_MS) {
              hasActiveTabs = true
              break
            }
          }
        } catch (e) {
          console.error('Failed to parse active tabs:', e)
        }
      }

      // If no other tabs were recently active, this is a brand new browser session
      if (!hasActiveTabs) {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i)
          if (key && key.startsWith('sb-')) {
            localStorage.removeItem(key)
          }
        }
        localStorage.removeItem('admin_last_active')
      }

      // Generate a brand new unique tab ID
      tabId = Math.random().toString(36).substring(2, 15)
      sessionStorage.setItem('admin_tab_id', tabId)
    }

    // Keep this tab's heartbeat updated in localStorage
    const updateHeartbeat = () => {
      if (!tabId) return
      try {
        const storedTabs = localStorage.getItem('active_admin_tabs')
        const tabs = storedTabs ? (JSON.parse(storedTabs) as Record<string, number>) : {}
        const currentTime = Date.now()

        const cleanTabs: Record<string, number> = {}
        for (const [id, lastSeen] of Object.entries(tabs)) {
          if (currentTime - lastSeen < TIMEOUT_MS || id === tabId) {
            cleanTabs[id] = lastSeen
          }
        }

        cleanTabs[tabId] = currentTime
        localStorage.setItem('active_admin_tabs', JSON.stringify(cleanTabs))
      } catch (e) {
        console.error('Error updating heartbeat:', e)
      }
    }

    updateHeartbeat()
    setInterval(updateHeartbeat, 15000)

    // Remove tab record on unload
    window.addEventListener('beforeunload', () => {
      if (!tabId) return
      try {
        const storedTabs = localStorage.getItem('active_admin_tabs')
        if (storedTabs) {
          const tabs = JSON.parse(storedTabs) as Record<string, number>
          delete tabs[tabId]
          localStorage.setItem('active_admin_tabs', JSON.stringify(tabs))
        }
      } catch { /* ignore */ }
    })
  } catch (e) {
    console.error('Heartbeat session tracking error:', e)
  }
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    detectSessionInUrl: isBrowser,
    // a lock per tab, not the browser-wide one: with several RollerToolkit tabs open, one tab stuck holding the shared
    // lock (admin's "Checking access…") made every other tab's requests wait forever ("haven't been added yet")
    lock: processLock,
  },
})
