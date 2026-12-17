import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { Home, Truck, ReceiptText, ShoppingBag, UserRound, LogOut, Droplet, MapPin, Phone, Bell } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api } from '../api';
import { Avatar, Badge } from './ui';
import { InstallButton, OfflineBanner } from './PwaControls';
import { titleCase } from '../utils';

const NAV = [
  { to: '/portal', label: 'Overview', short: 'Overview', icon: Home, end: true },
  { to: '/portal/deliveries', label: 'Deliveries', short: 'Deliveries', icon: Truck },
  { to: '/portal/bills', label: 'Bills & Payments', short: 'Bills', icon: ReceiptText },
  { to: '/portal/orders', label: 'My Orders', short: 'Orders', icon: ShoppingBag },
  { to: '/portal/profile', label: 'My Profile', short: 'Profile', icon: UserRound }
];

export default function PortalLayout() {
  const { customer, logoutCustomer } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [business, setBusiness] = useState({ name: 'AquaFlow Water Supply', tagline: '', phone: '', address: '', city: '' });
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    api('/portal/business', { portal: true }).then(setBusiness).catch(() => {});
    api('/notifications', { portal: true }).then((d) => setUnread(d.unread)).catch(() => {});
  }, [location.pathname]);

  const logout = () => {
    logoutCustomer();
    navigate('/portal/login');
  };

  return (
    <div className="portal-shell">
      <OfflineBanner />
      <header className="portal-header">
        <div className="portal-bubbles" aria-hidden="true">
          <span /><span /><span /><span />
        </div>
        <div className="portal-header-top">
          <Link to="/portal" className="portal-brand">
            <span className="brand-logo"><Droplet size={20} fill="currentColor" /></span>
            <div>
              <strong>{business.name}</strong>
              <span>{business.tagline || 'Customer Portal'}</span>
            </div>
          </Link>
          <div className="portal-user">
            <span className="portal-hello">
              <span>Welcome</span>
              <strong>{customer?.name}</strong>
            </span>
            <Avatar name={customer?.name} size="sm" />
            <InstallButton className="btn btn-soft btn-sm portal-install" />
            <button className="icon-btn portal-logout" onClick={logout} title="Sign out"><LogOut size={17} /></button>
          </div>
        </div>
        <div className="portal-header-nav">
          <div className="portal-customer-meta">
            <Badge status="active" label={customer?.code || 'Customer'} />
            <span>{customer?.area || ''}</span>
            <span className="portal-account-status">{titleCase(customer?.status || 'active')} account</span>
          </div>
          <nav className="portal-nav">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `portal-nav-link ${isActive ? 'active' : ''}`}>
                  <Icon size={16} />
                  {item.label}
                  {item.to === '/portal' && unread > 0 && <span className="portal-unread">{unread}</span>}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="portal-main">
        <Outlet />
      </main>

      <footer className="portal-footer">
        <div>
          <strong>{business.name}</strong>
          <span>Thank you for choosing us.</span>
        </div>
        <div className="portal-footer-contact">
          {business.phone && <span><Phone size={14} /> {business.phone}</span>}
          {(business.address || business.city) && <span><MapPin size={14} /> {business.address}{business.city ? `, ${business.city}` : ''}</span>}
        </div>
      </footer>

      <nav className="portal-tabbar" aria-label="Portal navigation">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `portal-tab ${isActive ? 'active' : ''}`}>
              <span className="portal-tab-icon">
                <Icon size={20} />
                {item.to === '/portal' && unread > 0 && <span className="portal-tab-badge">{unread > 9 ? '9+' : unread}</span>}
              </span>
              <span className="portal-tab-label">{item.short}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
