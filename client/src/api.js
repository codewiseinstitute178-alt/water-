const ADMIN_TOKEN = 'wsm_admin_token';
const ADMIN_USER = 'wsm_admin_user';
const PORTAL_TOKEN = 'wsm_portal_token';
const PORTAL_USER = 'wsm_portal_user';

function getToken(portal) {
  return localStorage.getItem(portal ? PORTAL_TOKEN : ADMIN_TOKEN);
}

export function readSession(portal = false) {
  try {
    const token = getToken(portal);
    const raw = localStorage.getItem(portal ? PORTAL_USER : ADMIN_USER);
    if (!token || !raw) return { token: null, user: null };
    return { token, user: JSON.parse(raw) };
  } catch {
    return { token: null, user: null };
  }
}

export function storeSession(portal, token, user) {
  localStorage.setItem(portal ? PORTAL_TOKEN : ADMIN_TOKEN, token);
  localStorage.setItem(portal ? PORTAL_USER : ADMIN_USER, JSON.stringify(user));
}

export function clearSession(portal) {
  localStorage.removeItem(portal ? PORTAL_TOKEN : ADMIN_TOKEN);
  localStorage.removeItem(portal ? PORTAL_USER : ADMIN_USER);
}

async function parseError(res) {
  try {
    const data = await res.json();
    return data.error || `Request failed (${res.status})`;
  } catch {
    return `Request failed (${res.status})`;
  }
}

const OFFLINE_ERROR = 'Cannot reach the server. Check that the server is running and this device is on the same Wi-Fi.';

export async function api(path, { method = 'GET', body, portal = false } = {}) {
  const token = getToken(portal);
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
  } catch {
    throw new Error(OFFLINE_ERROR);
  }
  if (!res.ok) {
    if (res.status === 401 && token) {
      window.dispatchEvent(new CustomEvent('wsm:unauthorized', { detail: { portal } }));
    }
    throw new Error(await parseError(res));
  }
  if (res.status === 204) return null;
  return res.json();
}

export async function download(path, { portal = false, fallbackName = 'download' } = {}) {
  const token = getToken(portal);
  let res;
  try {
    res = await fetch(`/api${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {}
    });
  } catch {
    throw new Error(OFFLINE_ERROR);
  }
  if (!res.ok) throw new Error(await parseError(res));
  const disposition = res.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match ? match[1] : fallbackName;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
