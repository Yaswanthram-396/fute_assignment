import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute'
import { Layout } from './components/Layout'
import { ToastProvider } from './components/ui/Toast'
import { ApprovedChangesPage } from './pages/ApprovedChangesPage'
import { DesignerDashboard } from './pages/DesignerDashboard'
import { ForbiddenPage } from './pages/ForbiddenPage'
import { LoginPage } from './pages/LoginPage'
import { MarketingDashboard } from './pages/MarketingDashboard'
import { NotificationsPage } from './pages/NotificationsPage'
import { ProjectDetailPage } from './pages/ProjectDetailPage'
import { ProjectsPage } from './pages/ProjectsPage'
import { ReviewerDashboard } from './pages/ReviewerDashboard'
import { ReviewDetailPage } from './pages/ReviewDetailPage'
import { ReviewQueuePage } from './pages/ReviewQueuePage'

// Route guards are for user experience only. The API enforces every permission.
export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<HomeRedirect />} />

            <Route element={<Layout />}>
              <Route path="/forbidden" element={<ForbiddenPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />

              <Route element={<ProtectedRoute roles={['DESIGNER']} />}>
                <Route path="/designer" element={<DesignerDashboard />} />
              </Route>

              <Route element={<ProtectedRoute roles={['REVIEWER']} />}>
                <Route path="/reviewer" element={<ReviewerDashboard />} />
                <Route path="/reviewer/reviews" element={<ReviewQueuePage />} />
                <Route path="/reviewer/reviews/:reviewId" element={<ReviewDetailPage />} />
              </Route>

              <Route element={<ProtectedRoute roles={['MARKETING']} />}>
                <Route path="/marketing" element={<MarketingDashboard />} />
                <Route path="/marketing/changes" element={<ApprovedChangesPage />} />
              </Route>

              <Route element={<ProtectedRoute roles={['DESIGNER', 'REVIEWER']} />}>
                <Route path="/projects" element={<ProjectsPage />} />
                <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
