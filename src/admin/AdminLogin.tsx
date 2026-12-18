import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Zap, Lock, Eye, EyeOff, AlertCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/ui/Button'

export default function AdminLogin() {
  const navigate = useNavigate()
  const { signIn, user, isAllowed, loading } = useAuth()

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error,    setError]    = useState<string | null>(null)
  const [inactiveReason, setInactiveReason] = useState(false)

  // Check search params for inactivity reason
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('reason') === 'inactivity') {
      setInactiveReason(true)
      // Clean up the URL search params so on reload it won't persist
      window.history.replaceState({}, document.title, window.location.pathname)
    }
  }, [])

  // When auth context confirms user is allowed — redirect
  useEffect(() => {
    if (!loading && user && isAllowed) {
      navigate('/admin', { replace: true })
    }
  }, [loading, user, isAllowed, navigate])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) return
    setSubmitting(true)
    setError(null)

    const { error: signInError } = await signIn(email.trim(), password)

    if (signInError) {
      setError(signInError)
      setSubmitting(false)
      return
    }

    // signIn succeeded — AuthContext will update user + isAllowed
    // The useEffect above will handle the redirect once isAllowed is confirmed
    // If not allowed, show error after short delay
    setTimeout(() => {
      setSubmitting(false)
    }, 3000)
  }

  return (
    <div className="min-h-screen bg-tint-0f0b17 flex items-center justify-center p-4">
      {/* Background grid */}
      <div
        className="fixed inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(rgb(var(--c-purple-500)/0.08) 1px, transparent 1px),
                            linear-gradient(90deg, rgb(var(--c-purple-500)/0.08) 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative w-full max-w-sm"
      >
        {/* Logo */}
        <div className="flex flex-col items-center mb-8">
          <div className="h-14 w-14 rounded-2xl bg-purple-500/20 border border-purple-500/30 flex items-center justify-center mb-4">
            <Zap className="h-7 w-7 text-purple-400" />
          </div>
          <h1 className="font-display font-bold text-2xl text-white">
            Roller<span className="text-purple-400">Toolkit</span>
          </h1>
          <p className="text-slate-400 text-sm mt-1">Admin Access</p>
        </div>

        {/* Card */}
        <div className="bg-tint-1a1328 border border-slate-700/50 rounded-2xl p-8 shadow-[0_24px_64px_rgba(0,0,0,0.5)]">
          <div className="flex items-center gap-2 mb-6">
            <Lock className="h-4 w-4 text-slate-400" />
            <h2 className="font-display font-semibold text-white">Sign In</h2>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {inactiveReason && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-purple-950/20 border border-purple-700/30 mb-2"
              >
                <AlertCircle className="h-4 w-4 text-purple-400 shrink-0 mt-0.5" />
                <p className="text-xs text-purple-400 font-medium leading-relaxed">
                  Your session has ended automatically due to 3 hours of inactivity. For security, please sign in again.
                </p>
              </motion.div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-sm font-medium text-slate-300">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="your@email.com"
                required
                autoComplete="email"
                className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 placeholder:text-slate-600"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-sm font-medium text-slate-300">Password</label>
              <div className="relative">
                <input
                  id="password"
                  name="password"
                  type={showPass ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoComplete="current-password"
                  className="w-full bg-tint-0f0b17 border border-slate-700 rounded-xl text-sm text-white px-4 py-2.5 pr-10 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20 placeholder:text-slate-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPass(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-red-900/20 border border-red-700/30"
              >
                <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                <p className="text-sm text-red-400">{error}</p>
              </motion.div>
            )}

            <Button type="submit" className="w-full" loading={submitting} size="lg">
              Sign In
            </Button>
          </form>

          <p className="text-center text-xs text-slate-600 mt-6">
            Access restricted to authorized administrators only.
          </p>
        </div>

        <div className="text-center mt-6">
          <button
            onClick={() => navigate('/')}
            className="text-sm text-slate-500 hover:text-slate-300 transition-colors"
          >
            ← Back to Toolkit
          </button>
        </div>
      </motion.div>
    </div>
  )
}