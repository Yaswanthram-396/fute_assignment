import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { HomeRedirect, ProtectedRoute } from './auth/ProtectedRoute'
import { Layout } from './components/Layout'
import { ForbiddenPage } from './pages/ForbiddenPage'
import { LoginPage } from './pages/LoginPage'
import { ProjectDetailPage } from './pages/ProjectDetailPage'
import { RoleDashboard } from './pages/RoleDashboard'

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/forbidden" element={<ForbiddenPage />} />
          <Route path="/" element={<HomeRedirect />} />

          <Route element={<Layout />}>
            <Route element={<ProtectedRoute roles={['DESIGNER']} />}>
              <Route path="/designer" element={<RoleDashboard role="DESIGNER" />} />
            </Route>
            <Route element={<ProtectedRoute roles={['REVIEWER']} />}>
              <Route path="/reviewer" element={<RoleDashboard role="REVIEWER" />} />
            </Route>
            <Route element={<ProtectedRoute roles={['MARKETING']} />}>
              <Route path="/marketing" element={<RoleDashboard role="MARKETING" />} />
            </Route>
            <Route element={<ProtectedRoute roles={['DESIGNER', 'REVIEWER']} />}>
              <Route path="/projects/:projectId" element={<ProjectDetailPage />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}
