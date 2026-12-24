import './App.css'
import { Outlet, Route, Routes } from 'react-router-dom'
import SiteHeader from './components/SiteHeader'
import SiteFooter from './components/SiteFooter'
import WorkspaceLayout from './components/WorkspaceLayout'
import ProtectedRoute from './components/auth/ProtectedRoute'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import DestinationsPage from './pages/DestinationsPage'
import OverviewPage from './pages/OverviewPage'
import DeliveryDetailPage from './pages/DeliveryDetailPage'
import DeliveriesPage from './pages/DeliveriesPage'
import SettingsPage from './pages/SettingsPage'
import SignedDestinationsPage from './pages/SignedDestinationsPage'
import NotFoundPage from './pages/NotFoundPage'
import DeveloperDocsPage from './pages/DeveloperDocsPage'
import PrivacyPage from './pages/PrivacyPage'
import SupportPage from './pages/SupportPage'

function SiteLayout() {
  return (
    <div className="public-site">
      <SiteHeader />
      <Outlet />
      <SiteFooter />
    </div>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="*" element={<NotFoundPage />} />
      <Route element={<SiteLayout />}>
        <Route path="/docs" element={<DeveloperDocsPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
      </Route>
      <Route element={<ProtectedRoute />}>
        <Route element={<WorkspaceLayout />}>
          <Route path="/overview" element={<OverviewPage />} />
          <Route path="/destinations" element={<DestinationsPage />} />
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
