import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, readSession, storeSession, clearSession } from '../api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(() => readSession(false).user);
  const [customer, setCustomer] = useState(() => readSession(true).user);

  const loginAdmin = async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    storeSession(false, data.token, data.admin);
    setAdmin(data.admin);
    return data.admin;
  };

  const loginCustomer = async (mobile, password) => {
    const data = await api('/portal/login', { method: 'POST', body: { mobile, password }, portal: true });
    storeSession(true, data.token, data.customer);
    setCustomer(data.customer);
    return data.customer;
  };

  const registerCustomer = async (payload) => {
    const data = await api('/portal/register', { method: 'POST', body: payload, portal: true });
    if (data.token) {
      storeSession(true, data.token, data.customer);
      setCustomer(data.customer);
    }
    return data;
  };

  const logoutAdmin = () => {
    clearSession(false);
    setAdmin(null);
  };

  const logoutCustomer = () => {
    clearSession(true);
    setCustomer(null);
  };

  useEffect(() => {
    const handler = (event) => {
      if (event.detail?.portal) {
        clearSession(true);
        setCustomer(null);
      } else {
        clearSession(false);
        setAdmin(null);
      }
    };
    window.addEventListener('wsm:unauthorized', handler);
    return () => window.removeEventListener('wsm:unauthorized', handler);
  }, []);

  useEffect(() => {
    if (window.location.pathname.startsWith('/portal')) return;
    if (!readSession(false).token) return;
    api('/auth/me').then((me) => {
      setAdmin(me);
      const session = readSession(false);
      storeSession(false, session.token, me);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!window.location.pathname.startsWith('/portal')) return;
    if (!readSession(true).token) return;
    api('/portal/me', { portal: true }).then(({ customer: me }) => {
      setCustomer(me);
      const session = readSession(true);
      storeSession(true, session.token, me);
    }).catch(() => {});
  }, []);

  const value = useMemo(() => ({
    admin, customer, loginAdmin, loginCustomer, registerCustomer, logoutAdmin, logoutCustomer
  }), [admin, customer]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
