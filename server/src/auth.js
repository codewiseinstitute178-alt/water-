const jwt = require('jsonwebtoken');
const { getSetting } = require('./db');

async function secret() {
  if (process.env.JWT_SECRET) return String(process.env.JWT_SECRET);
  return getSetting('jwt_secret', 'change-me');
}

async function signAdmin(admin) {
  return jwt.sign({ id: admin.id, role: admin.role, kind: 'admin', name: admin.name }, await secret(), { expiresIn: '12h' });
}

async function signCustomer(customer) {
  return jwt.sign({ id: customer.id, role: 'customer', kind: 'customer', name: customer.name }, await secret(), { expiresIn: '30d' });
}

async function authenticate(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.user = jwt.verify(token, await secret());
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
}

const requireAdmin = (req, res, next) => {
  if (req.user?.kind !== 'admin' || req.user.role !== 'admin') return res.status(403).json({ error: 'Administrator access required' });
  next();
};

const requireStaff = (req, res, next) => {
  if (req.user?.kind !== 'admin') return res.status(403).json({ error: 'Staff access required' });
  next();
};

const requireCustomer = (req, res, next) => {
  if (req.user?.kind !== 'customer' || req.user.role !== 'customer') {
    return res.status(403).json({ error: 'Customer access required' });
  }
  next();
};

module.exports = { signAdmin, signCustomer, authenticate, requireAdmin, requireStaff, requireCustomer };
