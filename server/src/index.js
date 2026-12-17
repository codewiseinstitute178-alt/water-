require('express-async-errors');
const path = require('path');
const fs = require('fs');
const os = require('os');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { init } = require('./db');
const { authenticate, requireStaff, requireAdmin } = require('./auth');

const authRoutes = require('./routes/auth');
const portalRoutes = require('./routes/portal');
const dashboardRoutes = require('./routes/dashboard');
const customerRoutes = require('./routes/customers');
const employeeRoutes = require('./routes/employees');
const deliveryRoutes = require('./routes/deliveries');
const paymentRoutes = require('./routes/payments');
const inventoryRoutes = require('./routes/inventory');
const orderRoutes = require('./routes/orders');
const approvalRoutes = require('./routes/approvals');
const whatsappRoutes = require('./routes/whatsapp');
const notificationRoutes = require('./routes/notifications');
const reportRoutes = require('./routes/reports');
const settingsRoutes = require('./routes/settings');
const logRoutes = require('./routes/logs');

const app = express();
const PORT = process.env.PORT || 5000;

// Start database setup once; every request waits for it.
const ready = init();

app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false, hsts: false, crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  ready.then(() => next()).catch(next);
});

app.get('/api/health', (req, res) => res.json({ status: 'ok', app: 'Water Supply Manager', time: new Date().toISOString() }));

app.use('/api/auth', authRoutes);
app.use('/api/portal', portalRoutes);
app.use('/api/notifications', authenticate, notificationRoutes);

const adminApi = express.Router();
adminApi.use(authenticate, requireStaff);
adminApi.use('/dashboard', dashboardRoutes);
adminApi.use('/customers', customerRoutes);
adminApi.use('/employees', employeeRoutes);
adminApi.use('/deliveries', deliveryRoutes);
adminApi.use('/payments', paymentRoutes);
adminApi.use('/inventory', inventoryRoutes);
adminApi.use('/orders', orderRoutes);
adminApi.use('/approvals', approvalRoutes);
adminApi.use('/whatsapp', whatsappRoutes);
adminApi.use('/reports', reportRoutes);
adminApi.use('/settings', settingsRoutes);
app.use('/api', adminApi);

app.use('/api/logs', authenticate, requireAdmin, logRoutes);

const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (!process.env.VERCEL && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found' }));
app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    return res.status(400).json({ error: 'Request data is not valid. Please try again.' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Request data is too large' });
  }
  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ error: err.message || 'Invalid request' });
  }
  if (String(err.message || '').includes('UNIQUE constraint')) {
    return res.status(400).json({ error: 'A record with these details already exists' });
  }
  if (String(err.message || '').includes('FOREIGN KEY constraint')) {
    return res.status(400).json({ error: 'This record is linked to other data and cannot be changed' });
  }
  res.status(500).json({ error: 'Something went wrong on the server. Please try again.' });
});

if (!process.env.VERCEL) {
  ready.then(() => {
    app.listen(PORT, () => {
      const urls = [`http://localhost:${PORT}`];
      Object.values(os.networkInterfaces()).flat()
        .filter((n) => n && n.family === 'IPv4' && !n.internal)
        .forEach((n) => urls.push(`http://${n.address}:${PORT}`));
      console.log(`\n  Water Supply Manager running at:\n${urls.map((u) => `  - ${u}`).join('\n')}\n`);
    });
  }).catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

module.exports = app;
