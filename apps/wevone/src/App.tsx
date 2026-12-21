import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  Bell,
  BellRing,
  Check,
  Clock,
  CreditCard,
  FileText,
  FileBarChart,
  House,
  LayoutDashboard,
  Leaf,
  LogOut,
  MapPinned,
  Megaphone,
  MessageSquareText,
  PartyPopper,
  ReceiptText,
  MapPin,
  ScrollText,
  Menu,
  Settings,
  Moon,
  UserRoundCheck,
  Users,
  UserRound,
  X,
} from 'lucide-react'
import { Capacitor } from '@capacitor/core'
import { AnimatePresence, motion, Reorder, useReducedMotion } from 'framer-motion'
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom'
import { AuthProvider } from './auth/AuthContext'
import { api, getApiErrorMessage } from './auth/api'
import { useAuth } from './auth/useAuth'
import { ProtectedRoute } from './auth/ProtectedRoute'
import { LoadingState } from './components/LoadingState'
import { FullScreenLandingCarousel } from './components/FullScreenLandingCarousel'
import { OfflineDeadlineRuntime } from './notifications/OfflineDeadlineRuntime'
import './admin/admin.css'
import './App.css'

const ActivatePage = lazy(() => import('./auth/AuthPages').then((module) => ({ default: module.ActivatePage })))
const ChangePasswordPage = lazy(() => import('./auth/AuthPages').then((module) => ({ default: module.ChangePasswordPage })))
const LoginPage = lazy(() => import('./auth/AuthPages').then((module) => ({ default: module.LoginPage })))
const PortalPage = lazy(() => import('./auth/AuthPages').then((module) => ({ default: module.PortalPage })))
const RegisterPage = lazy(() => import('./auth/AuthPages').then((module) => ({ default: module.RegisterPage })))
const StaffPage = lazy(() => import('./auth/AuthPages').then((module) => ({ default: module.StaffPage })))
const MapPage = lazy(() => import('./maps/MapPages').then((module) => ({ default: module.MapPage })))
const MapEditorPage = lazy(() => import('./maps/MapPages').then((module) => ({ default: module.MapEditorPage })))
const ResidentBillsPage = lazy(() => import('./billing/BillingPages').then((module) => ({ default: module.ResidentBillsPage })))
const BillDetailPage = lazy(() => import('./billing/BillingPages').then((module) => ({ default: module.BillDetailPage })))
const AdminBillingPage = lazy(() => import('./billing/BillingPages').then((module) => ({ default: module.AdminBillingPage })))
const PaymentStatusPage = lazy(() => import('./billing/BillingPages').then((module) => ({ default: module.PaymentStatusPage })))
const MockCheckoutPage = lazy(() => import('./billing/PaymentPages').then((module) => ({ default: module.MockCheckoutPage })))
const PaymentResultPage = lazy(() => import('./billing/PaymentPages').then((module) => ({ default: module.PaymentResultPage })))
const AnnouncementsPage = lazy(() => import('./announcements/AnnouncementPages').then((module) => ({ default: module.AnnouncementsPage })))
const NotificationsPage = lazy(() => import('./announcements/AnnouncementPages').then((module) => ({ default: module.NotificationsPage })))
const AnnouncementManagerPage = lazy(() => import('./announcements/AnnouncementPages').then((module) => ({ default: module.AnnouncementManagerPage })))
const AdminDashboardPage = lazy(() => import('./admin/AdminPages').then((module) => ({ default: module.AdminDashboardPage })))
const ResidentApplicationsPage = lazy(() => import('./admin/AdminPages').then((module) => ({ default: module.ResidentApplicationsPage })))
const ResidentAccountsPage = lazy(() => import('./admin/AdminPages').then((module) => ({ default: module.ResidentAccountsPage })))
const ReportsPage = lazy(() => import('./admin/AdminPages').then((module) => ({ default: module.ReportsPage })))
const AuditLogPage = lazy(() => import('./admin/AdminPages').then((module) => ({ default: module.AuditLogPage })))
const ConcernPages = lazy(() => import('./concerns/ConcernPages').then((module) => ({ default: module.ConcernPages })))

const navigation = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Map', to: '/map' },
  { label: 'Contact', to: '/contact' },
]
const residentNavigation = [
  { label: 'Home', to: '/portal' },
  { label: 'Bills', to: '/bills' },
  { label: 'Announcements', to: '/announcements' },
  { label: 'Concerns', to: '/concerns' },
  { label: 'Map', to: '/map' },
]
type ResidentBottomTab = {
  id: 'home' | 'bills' | 'announcements' | 'map'
  label: string
  to: string
  icon: typeof House
}

const residentBottomTabs: ResidentBottomTab[] = [
  { id: 'home', label: 'Home', to: '/portal', icon: House },
  { id: 'bills', label: 'Bills', to: '/bills', icon: ReceiptText },
  { id: 'announcements', label: 'Announcements', to: '/announcements', icon: Bell },
  { id: 'map', label: 'Map', to: '/map', icon: MapPin },
]
const residentBottomTabsStorageKey = 'wevone-resident-mobile-navigation'
const currentYear = new Date().getFullYear()

const adminNavigation = [
  { label: 'Dashboard', to: '/admin/dashboard', icon: <LayoutDashboard size={18} /> },
  { label: 'Resident accounts', to: '/admin/residents', icon: <Users size={18} /> },
  { label: 'Applications', to: '/admin/applications', icon: <UserRoundCheck size={18} /> },
  { label: 'Monthly dues', to: '/admin/billing', icon: <ReceiptText size={18} /> },
  { label: 'Dues & receipts', to: '/staff/payment-status', icon: <FileText size={18} /> },
  { label: 'Map', to: '/admin/map', icon: <MapPinned size={18} /> },
  { label: 'Announcements', to: '/announcements/manage', icon: <Bell size={18} /> },
  { label: 'Resident concerns', to: '/staff/concerns', icon: <MessageSquareText size={18} /> },
  { label: 'Reports', to: '/admin/reports', icon: <FileBarChart size={18} /> },
  { label: 'System activity', to: '/admin/audit', icon: <ScrollText size={18} /> },
]
const staffNavigation = [
  { label: 'Dashboard', to: '/staff', icon: <LayoutDashboard size={18} /> },
  { label: 'Dues & receipts', to: '/staff/payment-status', icon: <FileText size={18} /> },
  { label: 'Locate homes', to: '/map', icon: <MapPinned size={18} /> },
  { label: 'Resident concerns', to: '/staff/concerns', icon: <MessageSquareText size={18} /> },
]

type HeaderNotification = {
  id: string
  title: string
  message: string
  isRead: boolean
  createdAt: string
}

function loadResidentBottomTabs() {
  const defaultTabs = [...residentBottomTabs]
  try {
    const storedOrder = window.localStorage.getItem(residentBottomTabsStorageKey)
    if (!storedOrder) return defaultTabs
    const ids: unknown = JSON.parse(storedOrder)
    if (!Array.isArray(ids) || ids.length !== residentBottomTabs.length) return defaultTabs

    const tabsById = new Map<string, ResidentBottomTab>(residentBottomTabs.map((tab) => [tab.id, tab]))
    const orderedTabs: ResidentBottomTab[] = []
    for (const id of ids) {
      if (typeof id !== 'string') return defaultTabs
      const tab = tabsById.get(id)
      if (!tab || orderedTabs.some((entry) => entry.id === tab.id)) return defaultTabs
      orderedTabs.push(tab)
    }
    return orderedTabs
  } catch (error) {
    console.warn('Unable to load resident navigation order.', error)
    return defaultTabs
  }
}

function isIOSDevice() {
  return Capacitor.getPlatform() === 'ios'
    || /iPhone|iPad|iPod/i.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

function ResidentBottomNavigation() {
  const { user } = useAuth()
  const [isIOS] = useState(isIOSDevice)
  const [tabs, setTabs] = useState(loadResidentBottomTabs)
  const dragging = useRef(false)

  useEffect(() => {
    if (!isIOS) return
    try {
      window.localStorage.setItem(
        residentBottomTabsStorageKey,
        JSON.stringify(tabs.map((tab) => tab.id)),
      )
    } catch (error) {
      console.error('Unable to save resident navigation order.', error)
    }
  }, [isIOS, tabs])

  if (user?.role !== 'RESIDENT') return null

  return (
    <nav
      aria-label="Resident mobile navigation"
      className={`resident-bottom-nav${isIOS ? ' is-ios' : ''}`}
    >
      <Reorder.Group
        aria-label="Resident navigation options"
        as="ul"
        axis="x"
        className="resident-bottom-nav-list"
        onReorder={setTabs}
        values={tabs}
      >
        {tabs.map((tab) => {
          const Icon = tab.icon
          return (
            <Reorder.Item
              className="resident-bottom-nav-item"
              dragListener={isIOS}
              key={tab.id}
              onDragEnd={() => {
                window.setTimeout(() => { dragging.current = false }, 0)
              }}
              onDragStart={() => { dragging.current = true }}
              value={tab}
              whileDrag={{ scale: 1.05, zIndex: 2 }}
            >
              <NavLink
                className={({ isActive }) => `resident-bottom-nav-link${isActive ? ' is-active' : ''}`}
                end={tab.to === '/portal'}
                onClick={(event) => {
                  if (dragging.current) event.preventDefault()
                }}
                to={tab.to}
              >
                <Icon aria-hidden="true" size={19} strokeWidth={1.9} />
                <span>{tab.label}</span>
              </NavLink>
            </Reorder.Item>
          )
        })}
      </Reorder.Group>
    </nav>
  )
}

function Brand() {
  return (
    <Link aria-label="WEVOne home" className="brand" to="/">
      <img alt="" className="brand-icon" src="/wevone-app-icon.png" />
      <img alt="" className="brand-wordmark brand-wordmark-light" src="/wevone-text-black.png" />
      <img alt="" className="brand-wordmark brand-wordmark-dark" src="/wevone-text-white.png" />
    </Link>
  )
}

function Header() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [openPopover, setOpenPopover] = useState<'notifications' | 'profile' | null>(null)
  const [notificationState, setNotificationState] = useState<{
    userId: string
    notifications: HeaderNotification[]
    unreadCount: number
    error: string
  } | null>(null)
  const { user, logout } = useAuth()
  const userId = user?.id ?? ''

  useEffect(() => {
    if (!userId) return
    let active = true
    async function loadNotifications() {
      try {
        const { data } = await api.get<{ notifications: HeaderNotification[]; unreadCount: number }>('/announcements/notifications/mine')
        if (active) {
          setNotificationState({
            userId,
            notifications: data.notifications,
            unreadCount: data.unreadCount,
            error: '',
          })
        }
      } catch (error) {
        if (!active) return
        setNotificationState({
          userId,
          notifications: [],
          unreadCount: 0,
          error: getApiErrorMessage(error),
        })
      }
    }
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadNotifications()
    }
    const interval = window.setInterval(refresh, 30_000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('wevone:notifications-updated', refresh)
    void loadNotifications()
    return () => {
      active = false
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('wevone:notifications-updated', refresh)
    }
  }, [userId])

  const activeNotificationState = userId && notificationState?.userId === userId
    ? notificationState
    : null
  const notifications = activeNotificationState?.notifications ?? []
  const unreadCount = activeNotificationState?.unreadCount ?? 0
  const notificationsLoading = Boolean(userId && !activeNotificationState)
  const notificationsError = activeNotificationState?.error ?? ''
  const visibleNavigation = user?.role === 'ADMIN'
    ? []
    : user?.role === 'RESIDENT'
      ? residentNavigation
      : user
        ? navigation.filter((item) => item.to === '/map')
        : navigation

  function closePopover() {
    setOpenPopover(null)
  }

  async function signOut() {
    closePopover()
    setMenuOpen(false)
    await logout()
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Brand />
        <nav
          aria-label="Primary navigation"
          className={`primary-navigation${menuOpen ? ' is-open' : ''}`}
          id="primary-navigation"
        >
          {visibleNavigation.map((item) => (
            <NavLink
              end={item.to === '/'}
              key={item.to}
              onClick={() => {
                setMenuOpen(false)
                closePopover()
              }}
              to={item.to}
            >
              {item.label}
            </NavLink>
          ))}
          {!user && (
            <Link className="nav-login" onClick={() => setMenuOpen(false)} to="/login">
              Log in
            </Link>
          )}
          {!user && (
            <Link
              className="button button-primary nav-signup"
              onClick={() => setMenuOpen(false)}
              to="/register"
            >
              Sign up
            </Link>
          )}
        </nav>
        <div className="header-controls">
          {user && (
            <div className="header-user-actions">
              <div
                className={`header-popover${openPopover === 'notifications' ? ' is-open' : ''}`}
                onMouseEnter={() => setOpenPopover('notifications')}
                onMouseLeave={closePopover}
                onBlur={(event) => {
                  if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) closePopover()
                }}
              >
                <button
                  aria-controls="header-notifications"
                  aria-expanded={openPopover === 'notifications'}
                  aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
                  className="header-notification-link"
                  onClick={() => setOpenPopover(openPopover === 'notifications' ? null : 'notifications')}
                  type="button"
                >
                  <Bell size={18} />
                  {unreadCount > 0 && <span>{unreadCount > 99 ? '99+' : unreadCount}</span>}
                </button>
                <div aria-label="Notifications preview" className="header-popover-panel notifications-panel" id="header-notifications">
                  <div className="header-popover-heading">
                    <strong>Notifications</strong>
                    <span>{unreadCount} unread</span>
                  </div>
                  {notificationsLoading ? (
                    <p className="header-popover-message" role="status">Loading notifications…</p>
                  ) : notificationsError ? (
                    <p className="header-popover-message is-error" role="alert">{notificationsError}</p>
                  ) : notifications.length === 0 ? (
                    <p className="header-popover-message">You have no notifications yet.</p>
                  ) : (
                    <div className="header-notification-list">
                      {notifications.slice(0, 4).map((notification) => (
                        <Link
                          className={`header-notification-item${notification.isRead ? '' : ' is-unread'}`}
                          key={notification.id}
                          onClick={() => {
                            closePopover()
                            setMenuOpen(false)
                          }}
                          to="/notifications"
                        >
                          <span className="notification-unread-dot" />
                          <span>
                            <strong>{notification.title}</strong>
                            <small>{notification.message}</small>
                            <time dateTime={notification.createdAt}>
                              {new Date(notification.createdAt).toLocaleDateString('en-PH')}
                            </time>
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  <Link
                    className="header-notification-view-all"
                    onClick={() => {
                      closePopover()
                      setMenuOpen(false)
                    }}
                    to="/notifications"
                  >
                    View all notifications <ArrowRight size={15} />
                  </Link>
                </div>
              </div>
              <div
                className={`header-popover${openPopover === 'profile' ? ' is-open' : ''}`}
                onMouseEnter={() => setOpenPopover('profile')}
                onMouseLeave={closePopover}
                onBlur={(event) => {
                  if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) closePopover()
                }}
              >
                <button
                  aria-controls="header-profile-menu"
                  aria-expanded={openPopover === 'profile'}
                  aria-label="Profile menu"
                  className="header-notification-link"
                  onClick={() => setOpenPopover(openPopover === 'profile' ? null : 'profile')}
                  type="button"
                >
                  <UserRound size={18} />
                </button>
                <div aria-label="Profile options" className="header-popover-panel profile-panel" id="header-profile-menu">
                  <div className="header-profile-summary">
                    <strong>{user.fullName}</strong>
                    <small>{user.email || user.phone}</small>
                  </div>
                  <Link
                    onClick={() => {
                      closePopover()
                      setMenuOpen(false)
                    }}
                    to="/settings"
                  >
                    <Settings size={16} /> Settings
                  </Link>
                  <button className="profile-logout" onClick={() => void signOut()} type="button"><LogOut size={16} /> Log out</button>
                </div>
              </div>
            </div>
          )}
          {visibleNavigation.length > 0 && (
            <button
              aria-controls="primary-navigation"
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="menu-toggle"
              onClick={() => setMenuOpen((open) => !open)}
              type="button"
            >
              {menuOpen ? <X size={21} /> : <Menu size={21} />}
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

function Footer() {
  const location = useLocation()
  if (location.pathname !== '/') return null

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div>
          <Brand />
          <p className="footer-description">
            Payments, the village map, and HOA announcements for Wood Estate
            Village Phase 1—all in one place.
          </p>
        </div>
        <div className="footer-links">
          <span className="footer-label">Explore</span>
          <Link to="/about">About the community</Link>
          <Link to="/map">Village map</Link>
          <Link to="/concerns">Contact the HOA privately</Link>
        </div>
        <div className="footer-links">
          <span className="footer-label">Resident access</span>
          <Link to="/login">Sign in to your account</Link>
          <Link to="/register">Sign up</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {currentYear} Wood Estate Village Phase 1</span>
        <span className="footer-note">
          <span className="footer-dot" /> Built for our community
        </span>
      </div>
    </footer>
  )
}

function AdminWorkspace({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()

  return (
    <div className="admin-workspace">
      <aside aria-label="Admin workspace navigation" className="admin-sidebar">
        <div className="admin-sidebar-heading">
          <span className="admin-sidebar-kicker">ADMIN WORKSPACE</span>
          <strong>{user?.fullName ?? 'Administrator'}</strong>
          <small>Manage Wood Estate Village</small>
        </div>
        <nav aria-label="Admin sections" className="admin-sidebar-nav">
          {adminNavigation.map((item) => (
            <NavLink
              className={({ isActive }) => `admin-sidebar-link${isActive ? ' is-active' : ''}`}
              end={item.to === '/admin/dashboard'}
              key={item.to}
              to={item.to}
            >
              {item.icon}<span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="admin-workspace-main">{children}</div>
    </div>
  )
}

function StaffWorkspace({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()

  return (
    <div className="admin-workspace">
      <aside aria-label="Staff workspace navigation" className="admin-sidebar">
        <div className="admin-sidebar-heading">
          <span className="admin-sidebar-kicker">STAFF WORKSPACE</span>
          <strong>{user?.fullName ?? 'Staff member'}</strong>
          <small>Village operations</small>
        </div>
        <nav aria-label="Staff sections" className="admin-sidebar-nav">
          {staffNavigation.map((item) => (
            <NavLink
              className={({ isActive }) => `admin-sidebar-link${isActive ? ' is-active' : ''}`}
              end={item.to === '/staff'}
              key={item.to}
              to={item.to}
            >
              {item.icon}<span>{item.label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="admin-workspace-main">{children}</div>
    </div>
  )
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  return (
    <ProtectedRoute allowedRoles={['ADMIN']}>
      <AdminWorkspace>{children}</AdminWorkspace>
    </ProtectedRoute>
  )
}

function AdminStaffWorkspace({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  if (user?.role === 'ADMIN') return <AdminWorkspace>{children}</AdminWorkspace>
  return user?.role === 'STAFF' ? <StaffWorkspace>{children}</StaffWorkspace> : children
}

function StaffWorkspaceForRole({ children }: { children: React.ReactNode }) {
  const { user } = useAuth()
  return user?.role === 'STAFF' ? <StaffWorkspace>{children}</StaffWorkspace> : children
}

const phoneDepthColors = [
  '#C4CCC7', '#BEC6C1', '#B8C1BC', '#B3BCB7', '#ADB7B2', '#A8B1AC',
  '#A2ACA7', '#9DA7A2', '#98A19C', '#929C97', '#8C9792', '#87928D',
  '#828C87', '#7C8782',
]

function PhoneMockup() {
  return (
    <div aria-label="3D preview of the WEVOne resident dashboard" className="phone-stage">
      <span aria-hidden="true" className="phone-glow" />
      <span aria-hidden="true" className="phone-ground-shadow" />
      <div className="phone-float">
        <div className="phone-tilt">
          {phoneDepthColors.map((color, index) => (
            <div
              aria-hidden="true"
              className="phone-depth-layer"
              key={color}
              style={{ backgroundColor: color, transform: `translateZ(-${(index + 1) * 2}px)` }}
            />
          ))}
          <div className="phone-device">
            <span aria-hidden="true" className="phone-notch" />
            <div className="phone-screen">
              <div className="phone-screen-header">
                <span>Good morning,</span>
                <strong>Gabriel Solis!</strong>
              </div>
              <div className="phone-balance">
                <span>Amount due · Block 5 Lot 12</span>
                <strong><span style={{ color: '#000000' }}>₱1,450.00</span></strong>
                <Link className="phone-pay-button" to="/login">Pay now</Link>
              </div>
              <div className="phone-shortcuts">
                <span><i><CreditCard size={18} /></i>Pay</span>
                <span><i><FileText size={18} /></i>Bills</span>
                <span><i><MapPin size={18} /></i>Map</span>
              </div>
              <div className="phone-payments">
                <strong className="phone-payments-title">Recent payments</strong>
                <div className="phone-payment">
                  <span className="phone-payment-check"><Check size={15} /></span>
                  <span className="phone-payment-name"><strong>November dues</strong><small>Nov 18 · GCash</small></span>
                  <span className="phone-payment-status">Paid</span>
                </div>
                <div className="phone-payment">
                  <span className="phone-payment-check"><Check size={15} /></span>
                  <span className="phone-payment-name"><strong>October dues</strong><small>Oct 17 · Maya</small></span>
                  <span className="phone-payment-status">Paid</span>
                </div>
              </div>
              <div className="phone-bottom-nav">
                <span>Home</span><strong>Bills</strong><span>Map</span><span>Profile</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <svg aria-hidden="true" className="phone-village" viewBox="0 0 220 130">
        <path d="M4 116H216" stroke="#718278" strokeLinecap="round" strokeWidth="3" />
        <path d="M18 96 48 73l30 23v20H18z" fill="#F5E9D1" stroke="#40574A" strokeLinejoin="round" strokeWidth="3" />
        <path d="m12 96 36-29 36 29" fill="#D58C69" stroke="#40574A" strokeLinejoin="round" strokeWidth="3" />
        <path d="M43 98h12v18H43zM23 99h10v10H23zM62 99h10v10H62z" fill="#7EAC92" />
        <path d="M115 100 140 80l25 20v16h-50z" fill="#E8F0E7" stroke="#40574A" strokeLinejoin="round" strokeWidth="3" />
        <path d="m109 100 31-25 31 25" fill="#8BAE9A" stroke="#40574A" strokeLinejoin="round" strokeWidth="3" />
        <path d="M135 101h11v15h-11zM119 102h8v8h-8zM150 102h8v8h-8z" fill="#C99468" />
        <path d="M93 113c0-15 9-27 21-27" stroke="#6D987D" strokeLinecap="round" strokeWidth="4" />
        <circle cx="97" cy="82" r="13" fill="#A8C9B0" />
        <circle cx="183" cy="83" r="17" fill="#A8C9B0" />
        <path d="M183 99v17" stroke="#765A45" strokeLinecap="round" strokeWidth="4" />
      </svg>
      <div className="phone-announcement">
        <span>VILLAGE UPDATE</span>
        <strong><span style={{ color: '#000000' }}>HOA reminders, right on your phone</span></strong>
        <i><Bell size={18} /></i>
      </div>
      <img alt="" aria-hidden="true" className="phone-mascot" src="/wevone-cat-mascot.png" />
    </div>
  )
}

function LandingCarousel() {
  const slides = (
    <>
        <article className="landing-carousel-slide landing-slide-green">
          <h2>Your village, in your pocket</h2>
          <p>One app for dues, news and the village map.</p>
          <div className="landing-carousel-stats">
            <div><b>130+</b><span>Homes mapped</span></div>
            <div><b>4+</b><span>Ways to pay</span></div>
            <div><b>24/7</b><span>Access</span></div>
          </div>
          <img alt="" aria-hidden="true" className="landing-carousel-cat landing-cat-hero" src="/wevone-cat-wave.webp" />
          <div className="landing-feature-phone">
            <div className="landing-feature-notch" />
            <div className="landing-feature-greeting"><small>Good morning,</small><strong>Gabriel Solis!</strong></div>
            <div className="landing-feature-due">
              <small>Amount due · Block 5 Lot 12</small>
              <strong>₱1,450.00</strong>
              <span>Pay now</span>
            </div>
            <div className="landing-payment-row"><i><ReceiptText size={17} /></i><div><b>November dues</b><small>GCash</small></div><strong>Paid</strong></div>
            <div className="landing-payment-row"><i><Bell size={17} /></i><div><b>Water service notice</b><small>Pinned</small></div></div>
          </div>
        </article>

        <article className="landing-carousel-slide">
          <h2>Pay dues in seconds</h2>
          <p>GCash, Maya, or card. No more waiting for the collector.</p>
          <div className="landing-feature-phone landing-pay-phone">
            <div className="landing-feature-notch" />
            <strong className="landing-feature-heading">Pay dues</strong>
            <small className="landing-feature-muted">December 2026</small>
            <div className="landing-feature-due">
              <small>Total</small>
              <strong>₱500.00</strong>
            </div>
            <div className="landing-feature-methods">
              <span className="is-selected">GCash</span><span>Maya</span><span>Card</span><span>Bank</span>
            </div>
            <button type="button">Continue to GCash</button>
          </div>
        </article>

        <article className="landing-carousel-slide landing-slide-sand">
          <h2>Never miss an HOA notice</h2>
          <p>News, events and reminders land right on your phone.</p>
          <div className="landing-feature-phone landing-announcement-phone">
            <div className="landing-feature-notch" />
            <strong className="landing-feature-heading">Announcements</strong>
            <div className="landing-announcement-row"><i><Megaphone size={15} /></i><div><em>PINNED MAINTENANCE</em><b>Water service notice</b><small>Dec 9, 2026</small></div></div>
            <div className="landing-announcement-row">
              <i className="sand"><PartyPopper size={15} /></i><div><em>EVENT</em><b>Community clean-up</b><small>Dec 9, 2026</small></div>
            </div>
            <div className="landing-announcement-row">
              <i className="mint"><Clock size={15} /></i><div><em>GENERAL</em><b>HOA office hours</b><small>Dec 9, 2026</small></div>
            </div>
          </div>
          <div className="landing-feature-bubble"><BellRing size={14} /> 3 new updates</div>
          <img alt="" aria-hidden="true" className="landing-carousel-cat landing-cat-announcement" src="/wevone-cat-pose.webp" />
        </article>

        <article className="landing-carousel-slide landing-slide-dark">
          <h2>Find any house on the map</h2>
          <p>Search by house number. Open to residents and visitors.</p>
          <div className="landing-map-preview">
            <div className="landing-map-search"><MapPin size={15} /> House No. 12</div>
            <span className="landing-map-road road-one" />
            <span className="landing-map-road road-two" />
            <span className="landing-map-road road-three" />
            {[['one', ''], ['two', ''], ['three', ' is-featured'], ['four', ''], ['five', ''], ['six', '']].map(([position, featured]) => (
              <i aria-hidden="true" className={`landing-map-pin pin-${position}${featured}`} key={position} />
            ))}
            <div className="landing-map-result"><b>House No. 12</b><small>Block 5 · Lot 12</small></div>
          </div>
          <img alt="" aria-hidden="true" className="landing-carousel-cat landing-cat-map" src="/wevone-cat-wave.webp" />
        </article>

        <article className="landing-carousel-slide landing-slide-green">
          <h2>Every receipt, saved</h2>
          <p>See all your bills and payments in one dashboard.</p>
          <div className="landing-feature-phone landing-records-phone">
            <div className="landing-feature-notch" />
            <span>Recent transactions</span>
            {[
              ['2027-02 · MAYA', 'Dec 11, 2026', '₱500'],
              ['2027-01 · MAYA', 'Dec 10, 2026', '₱500'],
              ['2026-12 · GCASH', 'Dec 10, 2026', '₱500'],
            ].map(([title, date, amount]) => (
              <div className="landing-record-row" key={title}>
                <i><Check size={15} /></i>
                <div><b>{title}</b><small>{date}</small></div>
                <strong>{amount}</strong>
              </div>
            ))}
          </div>
          <div className="landing-feature-bubble landing-record-bubble"><ReceiptText size={14} /> Receipt saved</div>
          <img alt="" aria-hidden="true" className="landing-carousel-cat landing-cat-records" src="/wevone-cat-pose.webp" />
        </article>

        <article className="landing-carousel-slide landing-slide-sand">
          <h2>Raise a concern, privately</h2>
          <p>Message HOA staff directly. No group chats, no public posts.</p>
          <div className="landing-feature-phone landing-concern-phone">
            <div className="landing-feature-notch" />
            <span>Submit a concern</span>
            <div className="landing-concern-category"><i><Settings size={16} /></i><div><small>Category</small><b>Maintenance</b></div></div>
            <div className="landing-concern-message"><small>Message</small><p>The street light near Block 5 has been out for three nights.</p></div>
            <button type="button">Send to HOA</button>
            <div className="landing-concern-status"><MessageSquareText size={16} /><div><b>Drainage cleaning</b><small>In review</small></div></div>
          </div>
          <img alt="" aria-hidden="true" className="landing-carousel-cat landing-cat-concerns" src="/wevone-cat-wave.webp" />
        </article>

        <article className="landing-carousel-slide landing-slide-sand">
          <h2>Join Wood Estate Village</h2>
          <p>Verify your email, submit your household details, and wait for HOA approval.</p>
          <div className="landing-carousel-cta">
            <Link className="button button-primary" to="/register">Sign up</Link>
            <Link className="button button-outline" to="/login">Resident sign in</Link>
            <Link className="button button-outline" to="/map">View village map</Link>
          </div>
          <img alt="" aria-hidden="true" className="landing-carousel-cat landing-cat-cta" src="/wevone-cat-pose.webp" />
        </article>
    </>
  )

  return (
    <section className="landing-carousel-section" id="about" aria-label="WEVOne features">
      <div className="landing-carousel-viewport">
        <div className="landing-carousel-belt">
          <div className="landing-carousel-set">{slides}</div>
          <div aria-hidden="true" className="landing-carousel-set" inert>{slides}</div>
        </div>
      </div>
    </section>
  )
}

function HomePage() {
  return (
    <>
      <section className="hero-section">
        <div className="hero-content">
          <span className="hero-pill">Wood Estate Village · Phase 1</span>
          <h1>
            Village living,
            <br />
            <span>made simpler.</span>
          </h1>
          <p className="hero-copy">
            Pay your monthly dues online, get announcements from the HOA, and
            find any house on the village map. All in one place.
          </p>
          <div className="hero-actions">
            <Link className="button button-outline" to="/map">
              View village map
            </Link>
            <Link className="button button-primary" to="/login">
              Resident sign in
            </Link>
          </div>
          <div className="hero-stats">
            <div className="hero-stat">
              <span><MapPin size={20} /></span>
              <div><strong>130+</strong><small>Homes mapped</small></div>
            </div>
            <div className="hero-stat">
              <span aria-hidden="true" className="currency-mark">₱</span>
              <div><strong>4+ ways</strong><small>To pay online</small></div>
            </div>
            <div className="hero-stat">
              <span><Check size={20} /></span>
              <div><strong>24/7</strong><small>Online access</small></div>
            </div>
          </div>
        </div>
        <PhoneMockup />
      </section>

      <LandingCarousel />

      <section className="steps-section" id="how-it-works">
        <div className="steps-layout">
          <div className="steps-intro">
            <span className="steps-pill">Simple steps</span>
            <h2>How it works</h2>
            <p>Getting started takes a few minutes. No more waiting for the collector.</p>
            <Link className="button button-primary" to="/register">Sign up <ArrowRight size={18} /></Link>
          </div>
          <div className="steps-grid">
            <article className="step-card">
              <span className="step-icon"><UserRound size={22} /></span>
              <h3>1. Get your account</h3>
              <p>Verify your email and submit your household details for HOA approval.</p>
            </article>
            <article className="step-card">
              <span className="step-icon"><FileText size={22} /></span>
              <h3>2. Check your bill</h3>
              <p>See the itemized bill and due date on your dashboard.</p>
            </article>
            <article className="step-card">
            <span aria-hidden="true" className="step-icon currency-mark">₱</span>
              <h3>3. Pay and relax</h3>
              <p>Pay online and your receipt is saved automatically.</p>
            </article>
          </div>
        </div>
      </section>
    </>
  )
}

function HomeRoute() {
  const { user, status } = useAuth()
  if (status === 'loading') {
    return <LoadingState label="Loading your account" variant="page" />
  }
  if (!user) return <HomePage />

  const destination = user.role === 'ADMIN'
    ? '/admin/dashboard'
    : user.role === 'STAFF'
      ? '/staff'
      : '/portal'
  return <Navigate replace to={destination} />
}

function InnerPage({ children }: {
  eyebrow: string
  title: string
  description: string
  children: React.ReactNode
}) {
  return (
    <div className="inner-page">
      {children}
    </div>
  )
}

function AboutPage() {
  return (
    <InnerPage
      description="A friendly digital home for the residents and staff of Wood Estate Village Phase 1."
      eyebrow="ABOUT WEVONE"
      title="A closer-knit community starts with staying connected."
    >
      <div className="inner-content-card">
        <span className="benefit-icon green"><Leaf size={22} /></span>
        <h2>Designed around village life</h2>
        <p>WEVOne is a community portal in development for Wood Estate Village Phase 1. Its goal is to make household billing easier to follow, bring community announcements together, and help people find their way around the village.</p>
        <p>Resident accounts are created by the HOA to help keep access private and secure. Public visitors can explore the village map without seeing homeowners’ personal information.</p>
        <Link className="button button-primary" to="/login">Resident sign in <ArrowRight size={16} /></Link>
      </div>
    </InnerPage>
  )
}

function ContactPage() {
  return (
    <InnerPage
      description="WEVOne is being developed for Wood Estate Village Phase 1. For community matters, please reach out to your HOA through its existing channels."
      eyebrow="CONTACT"
      title="We’d love to hear from you."
    >
      <div className="contact-info-grid">
        <article className="inner-content-card">
          <span className="benefit-icon sand"><House size={22} /></span>
          <h2>For residents</h2>
          <p>For account access or household questions, please contact the HOA office directly. WEVOne keeps the relevant village services connected in one place.</p>
        </article>
        <article className="inner-content-card">
          <span className="benefit-icon sage"><MapPin size={22} /></span>
          <h2>For visitors</h2>
          <p>Looking for a home in the village? The public map is being prepared to make finding house numbers easier.</p>
          <Link className="inline-link" to="/map">View the map preview <ArrowRight size={15} /></Link>
        </article>
      </div>
    </InnerPage>
  )
}

function SettingsPage() {
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('wevone-theme') === 'dark')

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    localStorage.setItem('wevone-theme', darkMode ? 'dark' : 'light')
  }, [darkMode])

  return (
    <InnerPage
      description="Adjust the appearance and account preferences for WEVOne."
      eyebrow="ACCOUNT PREFERENCES"
      title="Settings."
    >
      <section className="settings-card">
        <div className="settings-row">
          <div className="settings-row-icon"><Moon size={20} /></div>
          <div className="settings-row-copy">
            <h2>Dark mode</h2>
            <p>Use a darker color theme across every page on this device.</p>
          </div>
          <label className="theme-toggle">
            <span className="sr-only">Enable dark mode</span>
            <input checked={darkMode} onChange={(event) => setDarkMode(event.target.checked)} type="checkbox" />
            <span aria-hidden="true" />
          </label>
        </div>
        <div className="settings-links">
          <Link className="button button-outline" to="/change-password">Change password <ArrowRight size={16} /></Link>
          <Link className="button button-outline" to="/notifications">Notification preferences <Bell size={16} /></Link>
        </div>
      </section>
    </InnerPage>
  )
}

function PageRoutes() {
  const location = useLocation()
  const reduceMotion = useReducedMotion()
  const transition = reduceMotion
    ? { duration: 0 }
    : { duration: 0.24, ease: [0.22, 1, 0.36, 1] as const }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.main
        animate={{ opacity: 1, y: 0 }}
        className="page-main"
        exit={{ opacity: 0, y: reduceMotion ? 0 : 7 }}
        initial={{ opacity: 0, y: reduceMotion ? 0 : 7 }}
        key={location.pathname}
        transition={transition}
      >
        <Suspense fallback={<LoadingState label="Loading page" variant="page" />}>
          <Routes location={location}>
            <Route element={<HomeRoute />} path="/" />
            <Route element={<AboutPage />} path="/about" />
            <Route element={<ContactPage />} path="/contact" />
            <Route element={<StaffWorkspaceForRole><MapPage /></StaffWorkspaceForRole>} path="/map" />
            <Route
              element={<ProtectedRoute><SettingsPage /></ProtectedRoute>}
              path="/settings"
            />
            <Route element={<LoginPage />} path="/login" />
            <Route element={<RegisterPage />} path="/register" />
            <Route element={<RegisterPage />} path="/signup" />
            <Route element={<ActivatePage />} path="/activate" />
            <Route
              element={<ProtectedRoute><PortalPage /></ProtectedRoute>}
              path="/portal"
            />
            <Route
              element={<ProtectedRoute><ChangePasswordPage /></ProtectedRoute>}
              path="/change-password"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['ADMIN']}><Navigate replace to="/admin/dashboard" /></ProtectedRoute>}
              path="/admin"
            />
            <Route
              element={<AdminRoute><AdminDashboardPage /></AdminRoute>}
              path="/admin/dashboard"
            />
            <Route
              element={<AdminRoute><ResidentApplicationsPage /></AdminRoute>}
              path="/admin/applications"
            />
            <Route
              element={<AdminRoute><ResidentAccountsPage /></AdminRoute>}
              path="/admin/residents"
            />
            <Route
              element={<AdminRoute><ReportsPage /></AdminRoute>}
              path="/admin/reports"
            />
            <Route
              element={<AdminRoute><AuditLogPage /></AdminRoute>}
              path="/admin/audit"
            />
            <Route
              element={<AdminRoute><MapEditorPage /></AdminRoute>}
              path="/admin/map"
            />
            <Route
              element={<AdminRoute><AdminBillingPage /></AdminRoute>}
              path="/admin/billing"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}><AdminStaffWorkspace><StaffPage /></AdminStaffWorkspace></ProtectedRoute>}
              path="/staff"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}><AdminStaffWorkspace><PaymentStatusPage /></AdminStaffWorkspace></ProtectedRoute>}
              path="/staff/payment-status"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['RESIDENT']}><ConcernPages /></ProtectedRoute>}
              path="/concerns"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['ADMIN', 'STAFF']}><AdminStaffWorkspace><ConcernPages /></AdminStaffWorkspace></ProtectedRoute>}
              path="/staff/concerns"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['RESIDENT']}><ResidentBillsPage /></ProtectedRoute>}
              path="/bills"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['RESIDENT']}><BillDetailPage /></ProtectedRoute>}
              path="/bills/:billId"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['RESIDENT']}><AnnouncementsPage /></ProtectedRoute>}
              path="/announcements"
            />
            <Route
              element={<ProtectedRoute><NotificationsPage /></ProtectedRoute>}
              path="/notifications"
            />
            <Route
              element={<AdminRoute><AnnouncementManagerPage /></AdminRoute>}
              path="/announcements/manage"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['RESIDENT']}><MockCheckoutPage /></ProtectedRoute>}
              path="/payments/mock-checkout/:paymentId"
            />
            <Route
              element={<ProtectedRoute allowedRoles={['RESIDENT']}><PaymentResultPage /></ProtectedRoute>}
              path="/payments/result/:paymentId"
            />
            <Route element={<HomePage />} path="*" />
          </Routes>
        </Suspense>
      </motion.main>
    </AnimatePresence>
  )
}

function App() {
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.getItem('wevone-theme') === 'dark' ? 'dark' : 'light'
  }, [])

  return (
    <BrowserRouter>
      <AuthProvider>
        <OfflineDeadlineRuntime />
        <AppFrame />
      </AuthProvider>
    </BrowserRouter>
  )
}

function AppFrame() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const isFullScreenLanding = pathname === '/landing'

  if (isFullScreenLanding) return <FullScreenLandingCarousel />

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <div className={`app-shell${user?.role === 'RESIDENT' ? ' has-resident-navigation' : ''}`}>
        <Header />
        <div id="main-content"><PageRoutes /></div>
        <Footer />
        <ResidentBottomNavigation />
      </div>
    </>
  )
}

export default App
