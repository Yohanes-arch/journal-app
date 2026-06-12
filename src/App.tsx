import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './hooks/useAuth'
import { NavigationGuardProvider } from './hooks/useNavigationGuard'
import { ThemeProvider } from './hooks/useTheme'
import { AppLayout } from './components/AppLayout'

const LoginPage = lazy(() =>
  import('./pages/LoginPage').then((module) => ({ default: module.LoginPage })),
)
const TimelinePage = lazy(() =>
  import('./pages/TimelinePage').then((module) => ({
    default: module.TimelinePage,
  })),
)
const CalendarPage = lazy(() =>
  import('./pages/CalendarPage').then((module) => ({
    default: module.CalendarPage,
  })),
)
const ChatPage = lazy(() =>
  import('./pages/ChatPage').then((module) => ({
    default: module.ChatPage,
  })),
)
const EntryEditorPage = lazy(() =>
  import('./pages/EntryEditorPage').then((module) => ({
    default: module.EntryEditorPage,
  })),
)
const InsightsPage = lazy(() =>
  import('./pages/InsightsPage').then((module) => ({
    default: module.InsightsPage,
  })),
)
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((module) => ({
    default: module.SettingsPage,
  })),
)

function RouteFallback() {
  return (
    <main className="loading-screen">
      <span className="loader-dot" />
      Opening your journal
    </main>
  )
}

function ProtectedRoute() {
  const { loading, session } = useAuth()

  if (loading) {
    return (
      <main className="loading-screen">
        <span className="loader-dot" />
        Opening your journal
      </main>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace />
  }

  return <AppLayout />
}

function AppRoutes() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          <Route index element={<Navigate to="/timeline" replace />} />
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="/calendar" element={<CalendarPage />} />
          <Route path="/chat" element={<ChatPage />} />
          <Route path="/entries/new" element={<EntryEditorPage />} />
          <Route path="/entries/:id" element={<EntryEditorPage />} />
          <Route path="/insights" element={<InsightsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/timeline" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <NavigationGuardProvider>
          <AppRoutes />
        </NavigationGuardProvider>
      </AuthProvider>
    </ThemeProvider>
  )
}
