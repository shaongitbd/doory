import { msg } from '@/i18n/catalog'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { PageLoader } from '@/app/PageLoader'
import { useAuth } from './AuthProvider'
import { RequireAuth } from './RequireAuth'
import { guestAccess } from './siteAccess'

/**
 * Route guard for the pages visitors can use without an account: the site pages, the gallery and the guest editor.
 * When the server turns guest access off (GUEST_ACCESS_ENABLED=false, a private instance) they ask to sign in like
 * the dashboard, and the home page opens the dashboard. `waitForSession` is for the editor routes, which must not
 * start before the server has said whether guests may use them.
 */
export function GuestGate({ waitForSession = false }: { waitForSession?: boolean }) {
  const { config, status } = useAuth()
  const location = useLocation()
  if (status === 'loading' && waitForSession) return <PageLoader label={msg("Checking your session")} />
  if (status === 'loading' || guestAccess(config)) return <Outlet />
  if (status === 'authenticated' && location.pathname === '/') return <Navigate to="/dashboard" replace />
  return <RequireAuth />
}
