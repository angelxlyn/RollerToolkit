import React, { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Lock, Mail, Eye, EyeOff, AlertCircle, ArrowLeft, ShieldCheck } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { Button } from '../components/ui/Button'

/** the boxes: dark like the rest of the site, also when the browser fills them in (no white autofill) */
const inputCls = 'w-full h-11 rounded-xl border border-slate-700 bg-tint-0f0b17 pl-10 text-sm text-white placeholder:text-slate-600 transition focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-500/20 ' +
  '[&:-webkit-autofill]:[-webkit-text-fill-color:#fff] [&:-webkit-autofill]:[caret-color:#fff] [&:-webkit-autofill]:shadow-[inset_0_0_0_1000px_rgb(var(--tint-0f0b17,15_11_23))]'

export default function AdminLogin() {
  const navigate = useNavigate()
  const { signIn, user, isAllowed, loading } = useAuth()

  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [capsOn,   setCapsOn]   = useState(false)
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

  const caps = (e: React.KeyboardEvent<HTMLInputElement>) => setCapsOn(e.getModifierState?.('CapsLock') ?? false)

  return (
    <div className="relative min-h-screen overflow-hidden bg-tint-0f0b17 flex items-center justify-center p-4">
      {/* background: the site's grid with a soft purple glow behind the card */}
      <div
        className="fixed inset-0 opacity-20 pointer-events-none"
        style={{
          backgroundImage: `linear-gradient(rgb(var(--c-purple-500)/0.08) 1px, transparent 1px),
                            linear-gradient(90deg, rgb(var(--c-purple-500)/0.08) 1px, transparent 1px)`,
          backgroundSize: '40px 40px',
        }}
      />
      <div className="pointer-events-none fixed left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-purple-600/15 blur-3xl" />

      <motion.div
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className="relative w-full max-w-sm"
      >
        <div className="overflow-hidden rounded-2xl border border-slate-700/60 bg-tint-1a1328/90 shadow-[0_24px_64px_rgba(0,0,0,0.55)] backdrop-blur">
          {/* the site's logo and name, as in the admin dashboard's header */}
          <div className="flex flex-col items-center border-b border-slate-700/60 bg-gradient-to-b from-purple-500/10 to-transparent px-8 pb-6 pt-8 text-center">
            <img src="/icons/favicon-192.png" alt="" className="h-16 w-16 object-contain drop-shadow-[0_4px_12px_rgba(168,85,247,0.35)]" />
            <h1 className="mt-3 font-display text-2xl font-bold text-white">
              Roller<span className="text-purple-400">Toolkit</span>
            </h1>
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-purple-400/30 bg-purple-500/10 px-2.5 py-0.5 text-xs font-semibold text-purple-200">
              <ShieldCheck className="h-3.5 w-3.5" />Admin
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4 p-8">
            {inactiveReason && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2 rounded-xl border border-purple-700/30 bg-purple-950/20 px-3 py-2.5"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-purple-400" />
                <p className="text-xs font-medium leading-relaxed text-purple-300">
                  Your session ended after 3 hours of inactivity. For security, please sign in again.
                </p>
              </motion.div>
            )}

            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-sm font-medium text-slate-300">Email</label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="email" name="email" type="email"
                  value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="your@email.com" required autoComplete="email"
                  className={`${inputCls} pr-4`}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-sm font-medium text-slate-300">Password</label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  id="password" name="password" type={showPass ? 'text' : 'password'}
                  value={password} onChange={e => setPassword(e.target.value)}
                  onKeyUp={caps} onKeyDown={caps}
                  placeholder="••••••••" required autoComplete="current-password"
                  className={`${inputCls} pr-11`}
                />
                <button
                  type="button" onClick={() => setShowPass(s => !s)}
                  aria-label={showPass ? 'Hide password' : 'Show password'} title={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {capsOn && <p className="text-xs text-amber-300">Caps Lock is on</p>}
            </div>

            {error && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-start gap-2 rounded-xl border border-red-700/30 bg-red-900/20 px-3 py-2.5"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <p className="text-sm text-red-400">{error}</p>
              </motion.div>
            )}

            <Button type="submit" className="w-full" loading={submitting} size="lg">
              Sign in
            </Button>

            <p className="text-center text-xs text-slate-500">
              Only for RollerToolkit admins.
            </p>
          </form>
        </div>

        <div className="mt-6 text-center">
          <button
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-sm text-slate-500 transition-colors hover:text-slate-300"
          >
            <ArrowLeft className="h-4 w-4" />Back to RollerToolkit
          </button>
        </div>
      </motion.div>
    </div>
  )
}
