import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Truck, UserRound, Package, Wallet, ShoppingBag,
  MessageCircle, BarChart3, History, Settings, Bell, Menu, X, LogOut,
  ChevronDown, CheckCheck, Droplet, AlertTriangle, UserPlus, MessageSquare, CreditCard
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../api';
import { Avatar, Badge } from './ui';
import { InstallButton, OfflineBanner } from './PwaControls';
import { fmtDate, timeAgo, titleCase } from '../utils';

const NAV_GROUPS = [
  { label: 'Overview', items: [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/approvals', label: 'Approvals', icon: CheckCheck }
  ] },
  {
    label: 'Management',
    items: [
      { to: '/customers', label: 'Customers', icon: Users },
      { to: '/deliveries', label: 'Deliveries', icon: Truck },
      { to: '/employees', label: 'Delivery Agents', icon: UserRound },
      { to: '/inventory', label: 'Inventory', icon: Package }
    ]
  },
  {
    label: 'Finance',
    items: [
      { to: '/payments', label: 'Payments & Billing', icon: Wallet },
      { to: '/orders', label: 'Orders', icon: ShoppingBag }
    ]
  },
  { label: 'Communication', items: [{ to: '/whatsapp', label: 'WhatsApp Center', icon: MessageCircle }] },
  {
    label: 'Insights',
    items: [
      { to: '/reports', label: 'Reports', icon: BarChart3 },
      { to: '/logs', label: 'Activity Logs', icon: History }
    ]
  },
  { label: 'System', items: [{ to: '/settings', label: 'Settings', icon: Settings }] }
];

const MOBILE_NAV = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/deliveries', label: 'Deliveries', icon: Truck },
  { to: '/payments', label: 'Payments', icon: Wallet }
];

const TITLES = {
  dashboard: ['Dashboard', 'Your business at a glance'],
  customers: ['Customers', 'Manage your water supply customers'],
  deliveries: ['Deliveries', 'Track daily bottle deliveries'],
  employees: ['Delivery Agents', 'Agent team and performance overview'],
  inventory: ['Inventory', 'Bottle stock and circulation'],
  payments: ['Payments', 'Collections and monthly bills'],
  orders: ['Orders', 'Customer water bottle orders'],
  approvals: ['Approvals', 'Approve or reject pending items'],
  whatsapp: ['WhatsApp Center', 'Messaging, templates and logs'],
  reports: ['Reports', 'Business performance insights'],
  logs: ['Activity Logs', 'System audit trail'],
  settings: ['Settings', 'Business, security and team']
};

const NOTIF_ICONS = {
  delivery: Truck, payment: Wallet, order: ShoppingBag, customer: UserPlus,
  stock: AlertTriangle, whatsapp: MessageCircle, contact: MessageSquare, default: Bell
};

export default function Layout() {
  const { admin, logoutAdmin } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState({ rows: [], unread: 0 });
  const notifRef = useRef(null);
  const profileRef = useRef(null);

  const section = location.pathname.split('/')[1] || 'dashboard';
  const [title, subtitle] = TITLES[section] || ['Dashboard', ''];

  useEffect(() => { setMenuOpen(false); setProfileOpen(false); setNotifOpen(false); }, [location.pathname]);

  const loadNotifications = () => {
    api('/notifications').then(setNotifications).catch(() => {});
  };

  useEffect(() => {
    loadNotifications();
    const timer = setInterval(loadNotifications, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setNotifOpen(false);
      if (profileRef.current && !profileRef.current.contains(e.target)) setProfileOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  const markAll = async () => {
    try {
      await api('/notifications/read-all', { method: 'PUT' });
      loadNotifications();
    } catch (e) { toast.error(e.message); }
  };

  const markRead = async (id) => {
    try {
      await api(`/notifications/${id}/read`, { method: 'PUT' });
      loadNotifications();
    } catch (e) { toast.error(e.message); }
  };

  const logout = () => {
    logoutAdmin();
    navigate('/login');
  };

  return (
    <div className="app-shell">
      {menuOpen && <div className="sidebar-backdrop" onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-logo"><Droplet size={22} fill="currentColor" /></div>
          <div className="brand-text">
            <strong>Water Supply</strong>
            <span>MANAGER</span>
          </div>
          <button className="sidebar-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="sidebar-nav">
          {NAV_GROUPS.map((group) => (
            <div className="nav-group" key={group.label}>
              <span className="nav-label">{group.label}</span>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink key={item.to} to={item.to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                    <Icon size={18} strokeWidth={2} />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="sidebar-user">
            <Avatar name={admin?.name} size="sm" />
            <div>
              <strong>{admin?.name}</strong>
              <span>{titleCase(admin?.role || 'admin')}</span>
            </div>
          </div>
          <div className="sidebar-version">Water Supply Manager v1.0</div>
        </div>
      </aside>

      <div className="main">
        <OfflineBanner />
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-btn menu-btn" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
            <div>
              <h1>{title}</h1>
              <p>{subtitle} <span className="topbar-date">· {fmtDate(new Date().toISOString())}</span></p>
            </div>
          </div>
          <div className="topbar-right">
            <InstallButton className="btn btn-soft btn-sm topbar-install" />
            <div className="popover-wrap" ref={notifRef}>
              <button className={`icon-btn notif-btn ${notifOpen ? 'active' : ''}`} onClick={() => { setNotifOpen(!notifOpen); setProfileOpen(false); }} aria-label="Notifications">
                <Bell size={19} />
                {notifications.unread > 0 && <span className="notif-count">{notifications.unread > 9 ? '9+' : notifications.unread}</span>}
              </button>
              {notifOpen && (
                <div className="popover notif-panel">
                  <div className="notif-head">
                    <div>
                      <strong>Notifications</strong>
                      <span>{notifications.unread} unread</span>
                    </div>
                    <button className="link-btn" onClick={markAll}><CheckCheck size={14} /> Mark all read</button>
                  </div>
                  <div className="notif-list">
                    {notifications.rows.length === 0 && <div className="notif-empty">You're all caught up.</div>}
                    {notifications.rows.slice(0, 12).map((n) => {
                      const Icon = NOTIF_ICONS[n.type] || NOTIF_ICONS.default;
                      return (
                        <button key={n.id} className={`notif-item ${n.is_read ? '' : 'unread'}`} onClick={() => markRead(n.id)}>
                          <span className={`notif-icon type-${n.type}`}><Icon size={16} /></span>
                          <span className="notif-text">
                            <span className="notif-title">{n.title}</span>
                            <span className="notif-msg">{n.message}</span>
                            <span className="notif-time">{timeAgo(n.created_at)}</span>
                          </span>
                          {!n.is_read && <span className="unread-dot" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="popover-wrap" ref={profileRef}>
              <button className="profile-chip" onClick={() => { setProfileOpen(!profileOpen); setNotifOpen(false); }}>
                <Avatar name={admin?.name} size="sm" />
                <span className="profile-meta">
                  <strong>{admin?.name}</strong>
                  <span>{admin?.role === 'admin' ? 'Administrator' : 'Staff'}</span>
                </span>
                <ChevronDown size={15} className="profile-chev" />
              </button>
              {profileOpen && (
                <div className="popover profile-menu">
                  <div className="profile-menu-head">
                    <Avatar name={admin?.name} />
                    <div>
                      <strong>{admin?.name}</strong>
                      <span>{admin?.email}</span>
                    </div>
                  </div>
                  <div className="profile-menu-row"><Badge status="active" label={titleCase(admin?.role || 'admin')} /></div>
                  <Link className="menu-item" to="/settings">Account settings</Link>
                  <button className="menu-item danger" onClick={logout}><LogOut size={15} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="mobile-tabbar" aria-label="Quick navigation">
        {MOBILE_NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `mobile-tab ${isActive ? 'active' : ''}`}>
            <Icon />
            <span>{label}</span>
          </NavLink>
        ))}
        <button className="mobile-tab" onClick={() => setMenuOpen(true)}>
          <Menu />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
