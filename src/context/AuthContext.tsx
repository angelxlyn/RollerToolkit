import React, { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { User } from '@supabase/supabase-js'

interface AuthContextType {
    user: User | null
    isAllowed: boolean
    loading: boolean
    signIn: (email: string, password: string) => Promise<{ error: string | null }>
    signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({
    user: null,
    isAllowed: false,
    loading: true,
    signIn: async () => ({ error: null }),
    signOut: async () => { },
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null)
    const [isAllowed, setIsAllowed] = useState(false)
    const [loading, setLoading] = useState(true)

    async function checkAllowed(u: User | null) {
        if (!u) { setIsAllowed(false); return }
        const { data } = await supabase
            .from('allowed_users')
            .select('id')
            .eq('id', u.id)
            .maybeSingle()
        setIsAllowed(!!data)
    }

    useEffect(() => {
        supabase.auth.getSession().then(async ({ data: { session } }) => {
            const u = session?.user ?? null
            setUser(u)
            await checkAllowed(u)
            setLoading(false)
        })

        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            async (_event, session) => {
                const u = session?.user ?? null
                setUser(u)
                await checkAllowed(u)
            }
        )

        return () => subscription.unsubscribe()
    }, [])

    async function signIn(email: string, password: string) {
        const { error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) return { error: error.message }
        return { error: null }
    }

    async function signOut() {
        await supabase.auth.signOut()
        setUser(null)
        setIsAllowed(false)
    }

    return (
        <AuthContext.Provider value={{ user, isAllowed, loading, signIn, signOut }}>
            {children}
        </AuthContext.Provider>
    )
}

export function useAuth() {
    return useContext(AuthContext)
}