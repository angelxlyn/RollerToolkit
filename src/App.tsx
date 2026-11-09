import React, { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { useAuth }      from './context/AuthContext'
import { Layout }       from './components/layout/Layout'
import { PageLoader }   from './components/ui/Spinner'

const Dashboard          = lazy(() => import('./pages/Dashboard'))
const EarningsCalculator = lazy(() => import('./pages/EarningsCalculator'))
const Merge              = lazy(() => import('./pages/Merge'))
const RoomSimulator      = lazy(() => import('./pages/RoomSimulator'))
const MinerSearch        = lazy(() => import('./pages/MinerSearch'))
const AdminLogin         = lazy(() => import('./pages/admin/AdminLogin'))
const AdminDashboard     = lazy(() => import('./pages/admin/AdminDashboard'))

// ── Admin route guard ─────────────────────────
// Shows loader while auth is being determined
// Only redirects AFTER auth state is confirmed
function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, isAllowed, loading } = useAuth()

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
            {/* Public pages */}
            <Route element={<Layout />}>
              <Route path="/"          element={<Dashboard />}          />
              <Route path="/earnings"  element={<EarningsCalculator />} />
              <Route path="/merge"     element={<Merge />}              />
              <Route path="/parts"     element={<Navigate to="/merge" replace />} />
              <Route path="/simulator" element={<RoomSimulator />}      />
              <Route path="/miners"    element={<MinerSearch />}        />
            </Route>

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