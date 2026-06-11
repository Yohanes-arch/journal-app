import {
  BarChart3,
  BookOpen,
  LogOut,
  PenLine,
  Settings,
  Sparkles,
} from 'lucide-react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'

const navItems = [
  { to: '/timeline', label: 'Timeline', icon: BookOpen },
  { to: '/entries/new', label: 'Write', icon: PenLine },
  { to: '/insights', label: 'Insights', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
]

export function AppLayout() {
  const { signOut, user } = useAuth()
  const navigate = useNavigate()

  function handleSidebarMouseLeave() {
    const activeElement = document.activeElement

    if (
      activeElement instanceof HTMLElement &&
      activeElement.closest('.sidebar')
    ) {
      activeElement.blur()
    }
  }

  async function handleSignOut() {
    await signOut()
    navigate('/login')
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" onMouseLeave={handleSidebarMouseLeave}>
        <NavLink to="/timeline" className="brand-mark" aria-label="Reflect home">
          <span className="brand-icon">
            <Sparkles size={20} />
          </span>
          <span className="brand-label">
            <strong>Reflect</strong>
            <small>Digital Mindfulness</small>
          </span>
        </NavLink>

        <nav className="nav-list" aria-label="Primary">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} className="nav-item">
              <item.icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <small>{user?.email}</small>
          <button type="button" className="icon-text-button" onClick={handleSignOut}>
            <LogOut size={16} />
            <span className="signout-label">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="mobile-nav">
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to} className="mobile-nav-item">
            <item.icon size={19} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </div>

      <section className="content-shell">
        <Outlet />
      </section>
    </div>
  )
}
