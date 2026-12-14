import React, { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { useAuth }      from './context/AuthContext'
import { PageLoader }   from './components/ui/Spinner'
import { LOCAL_ADMIN }  from './lib/localAdmin'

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
  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AuthProvider>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* Public site: the desktop. Old page links open that app's window. */}
            <Route path="/"          element={<Desktop />} />
            <Route path="/earnings"  element={<Desktop initialApp="earnings" />} />
            <Route path="/merge"     element={<Desktop initialApp="merge" />} />
            <Route path="/parts"     element={<Desktop initialApp="merge" />} />
            <Route path="/simulator" element={<Desktop initialApp="simulator" />} />
            <Route path="/miners"    element={<Desktop initialApp="miners" />} />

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