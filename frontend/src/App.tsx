import './App.css'
import { Outlet, Route, Routes } from 'react-router-dom'
import { useAuth } from './auth/useAuth'
import SiteHeader from './components/SiteHeader'
import WorkspaceLayout from './components/WorkspaceLayout'
import ProtectedRoute from './components/auth/ProtectedRoute'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import DestinationsPage from './pages/DestinationsPage'
import DestinationDetailPage from './pages/DestinationDetailPage'
import OverviewPage from './pages/OverviewPage'
import DeliveryDetailPage from './pages/DeliveryDetailPage'
import DeliveriesPage from './pages/DeliveriesPage'
import SettingsPage from './pages/SettingsPage'
import SignedDestinationsPage from './pages/SignedDestinationsPage'
import NotFoundPage from './pages/NotFoundPage'
import DeveloperDocsPage from './pages/DeveloperDocsPage'

function SiteLayout() {
  return (
    <>
      <SiteHeader />
      <Outlet />
    </>
  )
}

function DocsRoute() {
  const { authenticated } = useAuth()

  if (authenticated) {
    return (
      <WorkspaceLayout>
        <DeveloperDocsPage />
      </WorkspaceLayout>
    )
  }

  return (
    <>
      <SiteHeader />
      <DeveloperDocsPage />
    </>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="*" element={<NotFoundPage />} />
      <Route path="/docs" element={<DocsRoute />} />
      <Route element={<SiteLayout />}>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<WorkspaceLayout />}>
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/destinations" element={<DestinationsPage />} />
          <Route path="/destinations/:id" element={<DestinationDetailPage />} />
          <Route path="/deliveries" element={<DeliveriesPage />} />
          <Route path="/deliveries/:id" element={<DeliveryDetailPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route
            path="/signed-destinations"
            element={<SignedDestinationsPage />}
          />
        </Route>
      </Route>
    </Routes>
  )
}

export default App
