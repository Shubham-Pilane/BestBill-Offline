const { app, BrowserWindow, ipcMain, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

let mainWindow;

// Determine environment
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

// Set up AppData directory for BestBill POS
const userDataPath = app.getPath('userData'); // C:\Users\<Username>\AppData\Roaming\BestBill
const dbDir = userDataPath;
const uploadsDir = path.join(userDataPath, 'uploads');
const backupsDir = path.join(userDataPath, 'backups');

// Ensure all directories exist
[dbDir, uploadsDir, backupsDir].forEach(dir => {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
});

// Configure backend environment variables before booting
process.env.PORT = '5000';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'bestbill-pos-offline-secure-key-98765';
process.env.BESTBILL_DB_PATH = path.join(dbDir, 'bestbill.db');
process.env.BESTBILL_UPLOADS_PATH = uploadsDir;
process.env.BESTBILL_BACKUPS_PATH = backupsDir;
process.env.NODE_ENV = isDev ? 'development' : 'production';

console.log(`[ELECTRON] Starting BestBill POS Offline...`);
console.log(`[ELECTRON] Database Path: ${process.env.BESTBILL_DB_PATH}`);
console.log(`[ELECTRON] Uploads Path: ${process.env.BESTBILL_UPLOADS_PATH}`);
console.log(`[ELECTRON] Backups Path: ${process.env.BESTBILL_BACKUPS_PATH}`);

// Start the backend Express server
try {
  require('../backend/src/index.js');
  console.log(`[ELECTRON] Local Express Backend loaded successfully.`);
} catch (err) {
  console.error(`[ELECTRON] Failed to bootstrap local Express backend:`, err);
  app.whenReady().then(() => {
    dialog.showErrorBox(
      'BestBill Backend Fatal Error',
      `Failed to bootstrap the local Express backend server.\n\nError: ${err.message}\n\nStack:\n${err.stack}`
    );
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    title: 'BestBill POS - Offline Desktop Edition',
    icon: path.join(__dirname, '../frontend/public/logo.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  // Exclude native browser menus in production for a premium POS experience
  if (!isDev) {
    mainWindow.setMenuBarVisibility(false);
  }

  // Load correct target
  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '../frontend/dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Single Instance Lock handling
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  console.log(`[ELECTRON] Second instance detected. Quitting new process.`);
  app.quit();
} else {
  app.on('second-instance', (event, commandLine, workingDirectory) => {
    console.log(`[ELECTRON] Second instance attempted. Focusing primary window.`);
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

// Prioritize physical LAN IPv4 addresses (192.168.x.x -> 10.x.x.x -> 172.16-31.x.x) and skip virtual adapters
function getFilteredLanIps() {
  const interfaces = os.networkInterfaces();
  const virtualPattern = /virtual|vmware|vbox|hyper-v|vethernet|wsl|docker|loopback|bluetooth|tailscale|zerotier|hamachi|vpn/i;
  const preferred = [];
  const fallback = [];

  for (const [name, list] of Object.entries(interfaces)) {
    if (!Array.isArray(list)) continue;
    const isVirtual = virtualPattern.test(name);
    for (const address of list) {
      if (address.family !== 'IPv4' || address.internal) continue;
      if (address.address.startsWith('169.254.')) continue; // Skip APIPA link-local
      if (isVirtual) {
        fallback.push(address.address);
      } else {
        preferred.push(address.address);
      }
    }
  }

  const scoreIp = (ip) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    return 3;
  };

  preferred.sort((a, b) => scoreIp(a) - scoreIp(b));
  fallback.sort((a, b) => scoreIp(a) - scoreIp(b));
  return [...new Set([...preferred, ...fallback])];
}

// Expose LAN IP Retrieval via IPC
ipcMain.handle('get-lan-ip', () => {
  return getFilteredLanIps()[0] || '127.0.0.1';
});

ipcMain.handle('get-lan-ips', () => {
  return getFilteredLanIps();
});

// Expose Backup path for frontend display
ipcMain.handle('get-backup-path', () => {
  return backupsDir;
});
