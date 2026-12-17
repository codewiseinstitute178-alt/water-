import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import Layout from './components/Layout';
import PortalLayout from './components/PortalLayout';
import { AdminLogin, PortalLogin } from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import Dashboard from './pages/Dashboard';
import Customers from './pages/Customers';
import Deliveries from './pages/Deliveries';
import Employees from './pages/Employees';
import Inventory from './pages/Inventory';
import Payments from './pages/Payments';
import Orders from './pages/Orders';
import Approvals from './pages/Approvals';
import WhatsApp from './pages/WhatsApp';
import Reports from './pages/Reports';
import Logs from './pages/Logs';
import Settings from './pages/Settings';
import PortalOverview from './pages/portal/PortalOverview';
import PortalDeliveries from './pages/portal/PortalDeliveries';
import PortalBills from './pages/portal/PortalBills';
import PortalOrders from './pages/portal/PortalOrders';
import PortalProfile from './pages/portal/PortalProfile';

function RequireAdmin({ children }) {
  const { admin } = useAuth();
  const location = useLocation();
  if (!admin) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function RequireCustomer({ children }) {
  const { customer } = useAuth();
  const location = useLocation();
  if (!customer) return <Navigate to="/portal/login" replace state={{ from: location.pathname }} />;
  return children;
}

export default function App() {
  const { admin, customer } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={admin ? <Navigate to="/dashboard" replace /> : <AdminLogin />} />
      <Route path="/portal/login" element={customer ? <Navigate to="/portal" replace /> : <PortalLogin />} />
      <Route path="/portal/register" element={customer ? <Navigate to="/portal" replace /> : <Register />} />
      <Route path="/portal/forgot-password" element={<ForgotPassword />} />

      <Route path="/" element={<RequireAdmin><Layout /></RequireAdmin>}>
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<Dashboard />} />
        <Route path="customers" element={<Customers />} />
        <Route path="deliveries" element={<Deliveries />} />
        <Route path="employees" element={<Employees />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="payments" element={<Payments />} />
        <Route path="orders" element={<Orders />} />
        <Route path="approvals" element={<Approvals />} />
        <Route path="whatsapp" element={<WhatsApp />} />
        <Route path="reports" element={<Reports />} />
        <Route path="logs" element={<Logs />} />
        <Route path="settings" element={<Settings />} />
      </Route>

      <Route path="/portal" element={<RequireCustomer><PortalLayout /></RequireCustomer>}>
        <Route index element={<PortalOverview />} />
        <Route path="deliveries" element={<PortalDeliveries />} />
        <Route path="bills" element={<PortalBills />} />
        <Route path="orders" element={<PortalOrders />} />
        <Route path="profile" element={<PortalProfile />} />
      </Route>

      <Route path="*" element={<Navigate to={admin ? '/dashboard' : customer ? '/portal' : '/login'} replace />} />
    </Routes>
  );
}
