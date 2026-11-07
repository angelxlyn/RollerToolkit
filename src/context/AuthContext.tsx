import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import type { User } from '@supabase/supabase-js'

interface AuthContextType {
  user:      User | null
  isAllowed: boolean
  loading:   boolean
  signIn:    (email: string, password: string) => Promise<{ error: string | null }>
  signOut:   () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
  user:      null,
  isAllowed: false,
  loading:   true,
  signIn:    async () => ({ error: null }),
  signOut:   async () => {},
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user,      setUser]      = useState<User | null>(null)
  const [isAllowed, setIsAllowed] = useState(false)
  const [loading,   setLoading]   = useState(true)

  useEffect(() => {
    // Check existing session on mount
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      setLoading(false)
    })
  }, [])

  // Whenever user changes, check whitelist
  useEffect(() => {
    if (!user) {
      setIsAllowed(false)
      return
    }
    supabase
      .from('allowed_users')
      .select('id')
      .eq('id', user.id)
      .maybeSingle()
      .then(
        ({ data }) => setIsAllowed(!!data),
        () => setIsAllowed(false)
      )
  }, [user])

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { error: error.message }
    // Directly set user from the response — don't wait for onAuthStateChange
    if (data.user) {
      setUser(data.user)
    }
    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setUser(null)
    setIsAllowed(false)
  }, [])

  // Inactivity tracking for admin users (3 hours)
  useEffect(() => {
    if (!user || !isAllowed) return

    const INACTIVITY_TIMEOUT = 3 * 60 * 60 * 1000 // 3 hours
    const STORAGE_KEY = 'admin_last_active'

    const getStoredLastActive = () => {
      const stored = localStorage.getItem(STORAGE_KEY)
      return stored ? parseInt(stored, 10) : Date.now()
    }

    // Initialize last active timestamp
    let lastActive = getStoredLastActive()
    localStorage.setItem(STORAGE_KEY, lastActive.toString())

    const handleActivity = () => {
      lastActive = Date.now()
      localStorage.setItem(STORAGE_KEY, lastActive.toString())
    }

    // Set up listeners for various user activities
    const events = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart']
    events.forEach(event => {
      window.addEventListener(event, handleActivity, { passive: true })
    })

    // Check inactivity status every 10 seconds
    const interval = setInterval(() => {
      const now = Date.now()
      const storedLastActive = getStoredLastActive()
      if (now - storedLastActive >= INACTIVITY_TIMEOUT) {
        // Clear activity state
        localStorage.removeItem(STORAGE_KEY)
        // Perform sign out
        signOut().then(() => {
          // Redirect to login page with reason="inactivity"
          window.location.href = '/admin/login?reason=inactivity'
        })
      }
    }, 10000)

    return () => {
      events.forEach(event => {
        window.removeEventListener(event, handleActivity)
      })
      clearInterval(interval)
    }
  }, [user, isAllowed, signOut])

  return (
    <AuthContext.Provider value={{ user, isAllowed, loading, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}