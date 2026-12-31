import React, { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { useAuth }      from './context/AuthContext'
import { PageLoader }   from './components/ui/Spinner'
import { LOCAL_ADMIN }  from './lib/localAdmin'
import { useCurrencies } from './constants/currencies'
import { ALL_APP_SLUGS, appForSlug } from './lib/appRoutes'

const Desktop            = lazy(() => import('./desktop/Desktop'))
const AdminLogin         = lazy(() => import('./admin/AdminLogin'))
const AdminDashboard     = lazy(() => import('./admin/AdminDashboard'))

// ── Admin route guard ─────────────────────────
// Shows loader while auth is being determined
// Only redirects AFTER auth state is confirmed
function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isAllowed, loading } = useAuth()

  // dev server on localhost, before Supabase is set up: no sign-in needed
  if (LOCAL_ADMIN) return <>{children}</>

  // Still checking auth — don't redirect yet
  if (loading) return <PageLoader label="Checking access..." />

  // Auth confirmed — not logged in or not whitelisted
  if (!user || !isAllowed) return <Navigate to="/admin/login" replace />

  return <>{children}</>
}

export default function App() {
  useCurrencies() // a new currency list (loaded after the first paint) draws the site again
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* Public site: the desktop. Each app has its own address (/room-simulator…) that opens its window */}
            <Route path="/" element={<Desktop />} />
            {ALL_APP_SLUGS.map(slug => <Route key={slug} path={`/${slug}`} element={<Desktop initialApp={appForSlug(slug)} />} />)}

            {/* Admin login — no guard */}
            <Route path="/admin/login" element={<AdminLogin />} />

            {/* Admin dashboard — guarded */}
            <Route
              path="/admin"
              element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              }
            />
            <Route
              path="/admin/*"
              element={
                <AdminRoute>
                  <AdminDashboard />
                </AdminRoute>
              }
            />

            {/* Catch-all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  )
}