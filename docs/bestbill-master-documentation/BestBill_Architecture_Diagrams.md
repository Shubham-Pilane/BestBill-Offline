# BestBill Software Ecosystem — Technical Architecture Diagrams

> **Classification:** Internal Technical Reference | **Version:** 2.0.0 | **Date:** 2026-12-15  
> All diagrams are sanitized and contain **no production credentials, keys, salts, or PII**.

---

## Diagram 1: Overall BestBill Ecosystem Architecture
Illustrates how BestBill Desktop (`BestBill-Offline`), LAN Captain/Guest clients, referenced BestBill Android (`BestBill-apk`), Supabase Cloud, and the Vendor Super Admin Portal interact.

```mermaid
flowchart LR
    subgraph StoreLAN["Restaurant / Hotel Local Environment (Offline-First)"]
        PC["BestBill Desktop App\n(Electron + Express :5000 + SQLite)"]
        CAP["Captain / Waiter Browser\n(LAN HTTP + Socket.IO)"]
        GUEST["Guest Room Portal\n(QR / LAN HTTP)"]
        PRN["Thermal Printers\n(USB / Network 9100 / Bluetooth)"]
        PC <-->|"REST + Socket.IO"| CAP
        PC <-->|"Public Guest API"| GUEST
        PC -->|"ESC/POS & Raster"| PRN
    end

    subgraph Mobile["Mobile POS (d:\\BestBill-APK, v1.22)"]
        APK["BestBill Android APK\n(Capacitor 8 + sql.js WASM + LAN :8080)"]
    end

    subgraph Cloud["Cloud Control & Sync Layer"]
        SB[("Supabase Cloud\ndesktop_licenses | mobile_licenses\nhotels | daily_analytics")]
        SMTP["SMTP Server\n(Gmail / Custom SSL)"]
        ADMIN["Vendor Super Admin Portal\n(/admin - Toggle is_active)"]
    end

    PC -.->|"11 PM + Reconnect Sync (Non-Blocking)"| SB
    PC -.->|"Optional 15-min Analytics Sync"| SB
    PC -.->|"Scheduled Sales PDF"| SMTP
    APK -.->|"11 PM + Capacitor Network Sync"| SB
    ADMIN <-->|"Monitor & Revoke Hardware"| SB
```

---

## Diagram 2: BestBill Desktop Application Architecture
Shows the 3-tier Electron + Express + SQLite/React architecture inside `d:\BestBill-Offline`.

```mermaid
flowchart TB
    subgraph ElectronShell["Electron Main Process (electron/main.js)"]
        MAIN["Single-Instance Lock + BrowserWindow\nSets PORT=5000, BESTBILL_DB_PATH, JWT_SECRET"]
        IPC["IPC Bridge (electron/preload.js)\ngetLanIp(), getLanIps(), getBackupPath()"]
    end

    subgraph Frontend["React 18 + Vite PWA (frontend/src)"]
        UI["Pages: Dashboard, CaptainDashboard, MenuManagement,\nKitchenKOT, BillingHistory, Credit, Expenses,\nCancelOrders, Inventory, Lodging, GuestPortal, Profile"]
        AX["Axios Client (api.js)\nJWT Header + x-delete-password Interceptor"]
        SIO_C["Socket.IO Client + QR + pdfMake + Bluetooth Print"]
    end

    subgraph Backend["Express 5 Server (backend/src/index.js)"]
        MW["Middleware: cors(), express.json(), auth.js, deletePasswordGuard.js"]
        ROUTES["14 API Routers: auth, hotel, menu, tables, profile, bills,\nrooms, guest, kitchen, inventory, credit, expenses, cancelOrders, cloudSync"]
        SVCS["Services: licenseService, printService, printFormatter,\nprinterManager, kotNumberService, inventoryService,\nbackupService, emailReportService, cloudSyncService"]
        SIO_S["Socket.IO Server (room: hotel-<id>)"]
    end

    DATA[("Local AppData Storage\nbestbill.db | config.json | license.txt\nuploads/ | backups/")]

    MAIN --> Backend
    MAIN --> UI
    IPC <--> UI
    UI <--> AX --> MW --> ROUTES --> SVCS --> DATA
    SIO_C <--> SIO_S
```

---

## Diagram 3: BestBill Android Application Architecture (`d:\BestBill-APK`, v1.22)
Documents the verified Capacitor 8 hybrid runtime: Axios custom adapter, `localRouter.js`, WebAssembly `sql.js` persistence, native Java LAN/hardware plugins, Bluetooth printing, and Supabase `mobile_licenses` sync.

```mermaid
flowchart TB
    subgraph WebView["Capacitor WebView (React 18 + Vite)"]
        UI_M["Pages: Dashboard, Captain, Menu, KOT,\nBillingHistory, CancelOrders, Inventory, Profile"]
        AX_M["Axios Custom Adapter (api.js)\nDelete Lock Check -> localRouter.js"]
        ROUTER["localRouter.js\nAll REST /api/* Handlers + Mock Bearer Token"]
        INTP["internalPasswordService.js\nMaster Gate (90xx) + SQLite Passwords"]
        LIC_M["localLicenseService.js\nStrict Month/Year Keys + WebCrypto HMAC + IS_REVOKED"]
    end

    subgraph Storage["Local Persistence & Auth Context"]
        SQLJS[("sql.js WASM (23 Tables)\nBase64 -> Directory.Data/Documents bestbill.db")]
        LS[("localStorage\nlicense_*, cfg_*, bestbill_db fallback")]
    end

    subgraph Native["Native Android Java Plugins (com.bestbill.pos)"]
        HW["HardwareTrialPlugin.java\nANDROID_ID -> SharedPreferences"]
        LAN["LocalWebServerPlugin.java\nPort 8080 SSE + Waiter LAN executeApiBridge"]
        BT["Bluetooth Thermal Printers\n58mm / 80mm ESC/POS + Raster"]
    end

    SB_M[("Supabase Cloud\nmobile_licenses | hotels | daily_analytics")]

    UI_M --> AX_M --> ROUTER
    AX_M -.->|"Protected DELETE"| INTP
    ROUTER --> SQLJS
    ROUTER --> LIC_M
    LIC_M --> LS
    LIC_M <--> HW
    LAN <-->|"Waiter LAN Clients (:8080)"| ROUTER
    UI_M --> BT
    LIC_M -.->|"11 PM + @capacitor/network"| SB_M
```

---

## Diagram 4: Desktop License Activation & Validation Flow
Traces startup, trial tracking, key validation, HMAC signing, queued key promotion, offline 30-day suspension, and Supabase revocation.

```mermaid
flowchart TD
    START["API Request / Login / Startup"] --> REV{"isRevokedBySuperAdmin == true?"}
    REV -->|"Yes"| BLK_REV["HTTP 403 SERVICE_BLOCKED\nRedirect to /login Lock Screen"]
    REV -->|"No"| READ["Parse license.txt\nKEY, EXPIRY, TYPE, SIGNATURE, QUEUED_KEY"]
    READ --> TRIAL{"TYPE == 'trial'?"}
    TRIAL -->|"Yes"| CHK_TRIAL{"Now <= hotel.created_at + 30d?"}
    CHK_TRIAL -->|"Yes"| CHK_OFF
    CHK_TRIAL -->|"No"| BLK_EXP["HTTP 401/403 Trial Expired"]
    TRIAL -->|"No"| HMAC{"HMAC-SHA256(key|expiry|type)\n== SIGNATURE?"}
    HMAC -->|"Valid & Not Expired"| CHK_OFF{"Now - LAST_INTERNET_VERIFICATION\n>= 30 days?"}
    HMAC -->|"Invalid or Expired"| QCHK{"QUEUED_KEY present?"}
    QCHK -->|"Yes"| PROMOTE["Auto-Promote Queued Key\nCompute New Expiry + HMAC\nRewrite license.txt"] --> ALLOW["Allow Access"]
    QCHK -->|"No"| BLK_EXP
    CHK_OFF -->|"Yes (>=30d)"| BLK_OFF["HTTP 403 OFFLINE_SUSPENDED"]
    CHK_OFF -->|"No (<30d; warn >=25d)"| ALLOW
```

---

## Diagram 5: Monthly, Yearly & Permanent License Structure
Compares the three Desktop license tiers implemented in `licenseService.js` and highlights the missing Yearly slots (`10..11`).

```mermaid
flowchart LR
    KEY_IN["User / API Submits Key"] --> VALIDATE["validateKeyFormat(key)"]
    VALIDATE -->|"In MONTHLY_KEYS[0..11]\n(12/12 Defined)"| M["Monthly Tier\n+30 Days Expiry\nHMAC Signed"]
    VALIDATE -->|"In YEARLY_KEYS[0..9]\n(10/12 Defined; 2 Missing)"| Y["Yearly Tier\n+365 Days Expiry\nHMAC Signed"]
    VALIDATE -->|"In PERMANENT_KEYS[0..11]\n(12/12 Defined)"| P["Permanent Tier\nFixed 2099-12-31T23:59:59Z\nHMAC Signed"]
    VALIDATE -->|"No Match"| REJ["Reject: Invalid License Key"]
    M --> Q_OR_ACT{"Active Paid Plan?"}
    Y --> Q_OR_ACT
    P --> Q_OR_ACT
    Q_OR_ACT -->|"Yes"| QUEUE["Write QUEUED_KEY + QUEUED_SIGNATURE"]
    Q_OR_ACT -->|"No (Trial/Expired)"| ACT["Write ACTIVATION_KEY + SIGNATURE Immediately"]
```

---

## Diagram 6: Password Authentication & Enforcement Flow
Covers Login JWT issuance, Billing History unlock, and the global `x-delete-password` interceptor loop.

```mermaid
sequenceDiagram
    actor Owner
    participant UI as React Frontend
    participant API as Axios (api.js)
    participant BE as Express Backend
    participant CFG as config.json / SQLite

    Owner->>UI: Login (email, password)
    UI->>BE: POST /api/auth/login
    BE->>CFG: bcrypt.compare + License & Hardware Check
    BE-->>UI: JWT (18250d) + User & Module Flags

    Owner->>UI: Open Billing History
    UI->>BE: GET /api/hotel/internal-passwords/status
    alt billingHistoryPassword configured
        UI-->>Owner: Show Lock Screen
        Owner->>UI: Submit Password
        UI->>BE: POST /api/hotel/internal-passwords/verify
        BE->>CFG: Compare config.billingHistoryPassword
        BE-->>UI: valid: true (Unlock session in memory only)
    end

    Owner->>UI: Trigger Protected Delete (e.g. Menu Item)
    UI->>API: DELETE /api/menu/items/:id
    API->>BE: DELETE (no x-delete-password header)
    BE->>CFG: deletePasswordGuard checks config.deletePassword
    BE-->>API: 400 { requiresDeletePassword: true }
    API->>UI: requestDeletePassword() opens DeletePasswordModal
    Owner->>UI: Enter Delete Password (verified via /internal-passwords/verify)
    API->>BE: Retry DELETE with header x-delete-password
    BE-->>UI: 200 Deleted
```

---

## Diagram 7: Internal System Module Authorization Flow
Shows which Profile modules enforce hardcoded backend passcodes vs toggle-only persistence.

```mermaid
flowchart TD
    PROF["Profile Settings -> Modules & Licensing"] --> MOD{"Module Selected"}
    MOD -->|"License Key Update"| P1["Passcode Check (auth.js + Profile.jsx)\nBackend: /verify-license-passcode"]
    MOD -->|"Lodging (Rooms)"| P2["Passcode Check (hotel.js /toggle-lodging)\nUpdates config.lodgingEnabled"]
    MOD -->|"Automated Email Reports"| P3["Passcode Check (hotel.js /toggle-email-report)\nUpdates config.emailReportModuleEnabled"]
    MOD -->|"Online Analytics Sync"| P4["Passcode Check (cloudSync.js /verify-passcode)\n+ Owner Email/Password -> config.json"]
    MOD -->|"Set Internal Password"| P5["Master Code Check (hotel.js /verify-master)\nConfigures billingHistoryPassword & deletePassword"]
    MOD -->|"WhatsApp / Inventory / Token /\nCancel Orders / Multi-Menu"| FREE["Direct Toggle (hotel.js)\nNo Passcode Required"]
    MOD -->|"KOT Module"| ON["Always Enabled (kotEnabled = true)"]
```

---

## Diagram 8: Frontend-to-Backend Communication & Real-Time Sync
Shows HTTP REST routing, Vite vs Electron production origins, and Socket.IO event propagation.

```mermaid
flowchart LR
    subgraph Clients
        DESK_UI["Desktop Electron Renderer\n(file://dist/index.html -> localhost:5000/api)"]
        LAN_UI["LAN Captain / Guest Browser\n(http://<PC-IP>:5000 -> same-origin /api)"]
    end

    subgraph Server["Express + Socket.IO (:5000)"]
        REST["REST Endpoints /api/*"]
        SOCK["Socket.IO Room: hotel-<id>\nEvents: table-update, room-update, print-job"]
    end

    DESK_UI <-->|"JWT + x-delete-password"| REST
    LAN_UI <-->|"JWT / Public Guest Routes"| REST
    DESK_UI <-->|"register-hotel"| SOCK
    LAN_UI <-->|"register-hotel"| SOCK
    REST -->|"notifyUpdate(hotelId, event)"| SOCK
```

---

## Diagram 9: Database Connectivity & Auto-Cleanup Architecture
Shows how `db.js` bridges PostgreSQL-style queries onto native `node:sqlite` / `better-sqlite3` and manages backups & data retention.

```mermaid
flowchart TB
    APP["Route / Service calls db.query(sql, params)"] --> PRE["preprocessSql() in db.js\n1. $n -> ? positional mapping\n2. PG types -> SQLite types\n3. NOW()/CURRENT_TIMESTAMP -> datetime('now','localtime')\n4. true/false params -> 1/0"]
    PRE --> DRV{"SQLite Driver"}
    DRV -->|"Primary (Node >=22.5)"| NAT["node:sqlite DatabaseSync\nPRAGMA foreign_keys = ON"]
    DRV -->|"Fallback"| BTR["better-sqlite3"]
    NAT --> DBFILE[("%APPDATA%\\bestbill-desktop\\bestbill.db\n29 Tables synced by migrate.js")]
    BTR --> DBFILE
    DBFILE -->|"24h Cleanup (index.js)"| CLN["Retention:\nUnbilled Orders: 2d\nOrder Items: 3d (localtime)\nBills & Billed Orders: 1yr"]
    DBFILE -->|"Manual Backup/Restore"| BKP["backupService.js\nbestbill_backup_<ts>.db + config_backup_<ts>.json"]
```

---

## Diagram 10: Shared Services & Application Dependencies
Maps external services, hardware integrations, and background schedulers across the BestBill ecosystem.

```mermaid
flowchart TB
    CORE["BestBill Backend Core"] --> LICS["licenseService.js\nHardware UUID + HMAC + Supabase Sync"]
    CORE --> PRN["printService.js + printFormatter.js + printerManager.js\nWindows USB Spooler / TCP 9100 / Devanagari Canvas PNG"]
    CORE --> MAIL["emailReportService.js\nPDFKit + Nodemailer Cron (Daily/Weekly/Monthly)"]
    CORE --> CSYNC["cloudSyncService.js\n15-Min Supabase Analytics Upsert"]
    CORE --> KOT["kotNumberService.js\nSerialized Daily KOT #1..N Reset"]
    CORE --> INV["inventoryService.js\nBOM Recipe Auto-Deduction on Bill"]
    LICS --> SUPA["Supabase (desktop_licenses / mobile_licenses)"]
    CSYNC --> SUPA
```
