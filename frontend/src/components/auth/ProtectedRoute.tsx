import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../auth/useAuth'
import LoadingPage from '../LoadingPage'

function ProtectedRoute() {
  const { authenticated, isCheckingSession } = useAuth()
  const location = useLocation()

  if (isCheckingSession) return <LoadingPage />
  if (!authenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }

  return <Outlet />
}

export default ProtectedRoute
