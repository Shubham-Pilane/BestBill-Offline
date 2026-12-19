const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();
const { syncSchema } = require('./db/migrate');
const http = require('http');
const { initSocket } = require('./socket');
const { ensureLicenseFileExists } = require('./services/licenseService');

// Initialize license file
ensureLicenseFileExists();

const app = express();

// Middleware
const corsOptions = {
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-delete-password', 'Cache-Control', 'Pragma'],
  maxAge: 86400
};
app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[API RESPONSE] ${req.method} ${req.url} ${res.statusCode} (${duration}ms)`);
  });
  console.log(`[API REQUEST] ${req.method} ${req.url}`);
  next();
});
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/hotel', require('./routes/hotel'));
app.use('/api/menu', require('./routes/menu'));
app.use('/api/tables', require('./routes/tables'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/bills', require('./routes/bills'));
app.use('/api/rooms', require('./routes/rooms'));
app.use('/api/guest', require('./routes/guest'));
app.use('/api/kitchen', require('./routes/kitchen'));
app.use('/api/inventory', require('./routes/inventory'));
app.use('/api/credit', require('./routes/credit'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/cancel-orders', require('./routes/cancelOrders'));
app.use('/api/cloud-sync', require('./routes/cloudSync'));

app.get('/api/ping', (req, res) => {
  res.json({
    message: 'pong',
    server: 'BestBill-POS',
    port: Number(process.env.PORT || 8080),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    server: 'BestBill-POS',
    port: Number(process.env.PORT || 8080),
    message: 'BestBill API is running',
    timestamp: new Date().toISOString()
  });
});

// Serve frontend dist static assets and fallback for guest network access
const fs = require('fs');
const distPath = path.join(__dirname, '../../frontend/dist');
app.use(express.static(distPath, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('manifest.json')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    }
  }
}));
app.use((req, res, next) => {
  if (req.method !== 'GET') {
    return next();
  }
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/socket.io')) {
    return next();
  }
  const indexPath = path.join(distPath, 'index.html');
  if (fs.existsSync(indexPath)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(indexPath);
  } else {
    res.status(404).send('Frontend not built. Please run npm run build.');
  }
});

const PORT = process.env.PORT || 8080;
const db = require('./db/db');

// --- AUTO CLEANUP TASK (2 DAYS / 1 YEAR) ---
const runCleanupTask = async () => {
    try {
        console.log('[CLEANUP] Starting daily history cleanup (Orders: 2 days, Bills: 1 year, Items: Today)...');
        
        // 1. Delete all unbilled orders older than 2 days (transient, active, or cancelled orders)
        const resUnbilledOrders = await db.query(
            "DELETE FROM orders WHERE id NOT IN (SELECT order_id FROM bills) AND created_at < datetime('now', '-2 days')"
        );
        
        // 2. Delete billing history (bills) older than 1 year
        const resBills = await db.query(
            "DELETE FROM bills WHERE created_at < datetime('now', '-1 year')"
        );
        
        // 3. Delete billed orders older than 1 year
        const resBilledOrders = await db.query(
            "DELETE FROM orders WHERE id IN (SELECT order_id FROM bills) AND created_at < datetime('now', '-1 year')"
        );

        // 4. Delete item sales details (order_items) that are older than 3 days (local time)
        const resOrderItems = await db.query(
            "DELETE FROM order_items WHERE created_at < date('now', '-3 days', 'localtime')"
        );

        console.log(`[CLEANUP] Success: Removed ${resUnbilledOrders.rowCount} unbilled orders, ${resBills.rowCount} bills, ${resBilledOrders.rowCount} billed orders, and ${resOrderItems.rowCount} order items.`);
    } catch (err) {
        console.error('[CLEANUP] Error during cleanup:', err.message);
    }
};

// Run migrations before listening
syncSchema().then(() => {
    // Error handling middleware
    app.use((err, req, res, next) => {
        console.error('------- GLOBAL ERROR HANDLER -------');
        console.error('PATH:', req.path);
        console.error('METHOD:', req.method);
        console.error('ERROR:', err.message);
        console.error('STACK:', err.stack);
        console.error('------------------------------------');
        res.status(500).json({ message: 'Internal Server Error', error: err.message });
    });

    const server = http.createServer(app);
    // Keep TCP connections alive longer than mobile HTTP client idle timeouts to prevent stale socket resets
    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;
    server.requestTimeout = 120000;
    initSocket(server);

    server.listen(PORT, '0.0.0.0', () => {
        console.log(`Server running on port ${PORT} (Socket.IO active)`);
        // Run first cleanup on start
        runCleanupTask();
        // Set up daily interval (24 hours)
        setInterval(runCleanupTask, 1000 * 60 * 60 * 24);

        // Start email report background scheduler
        const emailReportService = require('./services/emailReportService');
        emailReportService.startScheduler();

        // Start cloud sync background scheduler (15-min interval)
        const cloudSyncService = require('./services/cloudSyncService');
        cloudSyncService.startCloudSyncScheduler();

        // Start automatic Supabase license & hardware sync (on start + daily at 11:00 PM + immediate reconnection recovery)
        const { syncDesktopUserToSupabase, checkSupabaseDesktopLicenseStatus } = require('./services/licenseService');
        
        let lastSuccessfulPingMs = 0;
        let isPendingNetworkRetry = false;

        const performLicenseSyncAndCheck = async () => {
          try {
            const statusRes = await checkSupabaseDesktopLicenseStatus();
            await syncDesktopUserToSupabase();
            if (statusRes) {
              lastSuccessfulPingMs = Date.now();
              isPendingNetworkRetry = false;
            }
          } catch (e) {
            isPendingNetworkRetry = true;
          }
        };

        // 1. Initial startup ping
        performLicenseSyncAndCheck();

        // 2. Normal schedule: 11:00 PM ping + immediate retry if offline previously
        setInterval(() => {
          const now = new Date();
          // Check if it's 11 PM (hour 23, minute 0)
          const is11PM = now.getHours() === 23 && now.getMinutes() === 0;
          
          if (is11PM || isPendingNetworkRetry) {
            performLicenseSyncAndCheck();
          }
        }, 1000 * 60 * 15); // Check every 15 minutes, but only execute if 11 PM or pending retry
    }).on('error', (err) => {
        console.error('Server Listen Error:', err.message);
    });
});

// Anti-exit guard
setInterval(() => {}, 1000 * 60);
