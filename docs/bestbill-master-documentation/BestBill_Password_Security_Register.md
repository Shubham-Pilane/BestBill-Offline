# BestBill Software Ecosystem — Access-Controlled Password & Security Register

> **Classification:** CONFIDENTIAL — INTERNAL MANAGEMENT & AUTHORIZED DEVELOPERS ONLY  
> **Version:** 2.0.0 | **Audit Date:** 2026-12-15  
> **Scope:** BestBill Desktop (`d:\BestBill-Offline`, `main` branch, v1.0.8) & BestBill Android APK (`d:\BestBill-APK`, v1.22 / versionCode 22)  
> **Security Rule (Prompt Section 12 & Deliverable 3):** **NO plaintext production passwords, passcodes, API keys, HMAC salts, or database credentials appear in this file.** All sensitive values are masked and mapped to Secure Vault IDs (`BB-CRED-*`).

---

## 1. Secure Vault Retrieval Procedure

1. Look up the **Vault Reference ID** (e.g., `BB-CRED-008`) in your approved encrypted password manager / enterprise secrets vault under the collection **`BestBill-Solutions / Production-Secrets`**.
2. Verify whether the credential is **hardcoded in source**, stored in **`backend/.env`**, stored in **`%APPDATA%\bestbill-desktop\config.json`**, or stored in **SQLite (`bestbill.db`) / Supabase**.
3. Follow the rotation procedure in [`BestBill_Developer_Maintenance_Guide.md`](./BestBill_Developer_Maintenance_Guide.md) before modifying any active credential. Never commit updated secrets into `backend/config.json` or `.env`.

---

## 2. Category 1 — Application Access Credentials

| Vault ID | Credential Name | Application | Purpose & Associated Feature | Exact File Location & Validator | Storage Type | Masked Value | Status | Update Procedure & Impact |
|---|---|---|---|---|---|---|---|---|
| **BB-CRED-001** | Owner Account Password | Desktop (SQLite `users`) | Owner authentication (`role='owner'`) for full POS, Settings, Reports, Licensing UI | `backend/src/routes/auth.js` (`POST /register` L65, `POST /login` L142 via `bcrypt.compare`) | Database-managed (`bcryptjs`, 10 rounds) | `$2a$10$••••••` | Active | Owner changes in Profile (`PUT /api/profile`) or resets via `/api/auth/forgot-password`; if Cloud Sync is enabled with same email, `auth.js:285-292` also syncs plaintext to `config.json`. |
| **BB-CRED-002** | Waiter / Staff Account Password | Desktop (SQLite `users`) | Waiter login (`role='waiter'`) restricted to `CaptainDashboard.jsx` & `Profile.jsx` | `backend/src/routes/hotel.js` (`POST /waiters` L89-108), `auth.js` (`POST /login`) | Database-managed (`bcryptjs`, 10 rounds) | `$2a$10$••••••` | Active | Owner adds/removes waiter in Profile (`POST/DELETE /api/hotel/waiters`). Deleting waiter is protected by `deletePasswordGuard`. |
| **BB-CRED-003** | Vendor Super Admin Portal Login | Shared Web Portal (`BestBill`) | Super Admin login at `http://localhost:5173/admin` to toggle `is_active` in Supabase | Referenced in `HARDWARE_LICENSING_ARCHITECTURE.md:214-218` (`VendorAdminPage.jsx`) | Documented static / Supabase Auth (External Repo) | `shub••••@pilane.com` / `Best••••#18` | Active (External Portal) | Rotate in Supabase Auth / external `VendorAdminPage` portal; **immediately remove plaintext from `HARDWARE_LICENSING_ARCHITECTURE.md:218`**. |
| **BB-CRED-004** | Guest Portal Phone Verification | Desktop Guest Portal | Verifies lodging room occupant by matching 10-digit guest phone number | `backend/src/routes/guest.js` (`POST /order` L56-61, `POST /verify-guest` L167-205) | Database-managed (`rooms.guest_phone`, plaintext) | `+91 ••••••` | Active | Set dynamically during room check-in (`POST /api/rooms/:id/book`). No JWT issued; each guest request verifies phone or `orderId`. |

---

## 3. Category 2 — Internal System Passwords (User-Configurable & Master Gate)

| Vault ID | Credential Name | Application | Purpose & Associated Feature | Exact File Location & Validator | Storage Type | Masked Value | Status | Update Procedure & Impact |
|---|---|---|---|---|---|---|---|---|
| **BB-CRED-005** | Internal Password Master Gate | Desktop | Master passcode required to open **Set Internal Password** modal & reset forgotten internal passwords | `backend/src/routes/hotel.js` (`INTERNAL_PASSWORD_MASTER` L753; `/internal-passwords/verify-master`, `/save`, `/remove`) | Hardcoded constant | `90••` (4 digits) | Active | Edit `INTERNAL_PASSWORD_MASTER` in `hotel.js:753`, rebuild backend/Electron installer. Frontend `Profile.jsx` & `DeletePasswordModal.jsx` submit it to backend (no frontend duplicate). |
| **BB-CRED-006** | Billing History Lock Password | Desktop | Gates entry to **Billing History & Sales Analytics** (`/history`) until verified on each visit | `backend/src/routes/hotel.js` (`/internal-passwords/verify` L866-889); `frontend/src/pages/BillingHistory.jsx` (L86-109, L187-218) | Local file (`%APPDATA%\bestbill-desktop\config.json` -> `billingHistoryPassword`, plaintext!) | `••••` (empty by default until set) | Configurable (Optional) | Update/Remove via **Profile → Modules and Licensing → Set Internal Password** (requires `BB-CRED-005`). Auth state does not persist across page unmount. |
| **BB-CRED-007** | Delete Operations Password | Desktop | Protects destructive `DELETE` API routes (menus, items, categories, tables, rooms, waiters, vendors, expenses, inventory, test data clear) | `backend/src/middleware/deletePasswordGuard.js` (`x-delete-password` header); `frontend/src/services/api.js:31-47`; `DeletePasswordModal.jsx` | Local file (`%APPDATA%\bestbill-desktop\config.json` -> `deletePassword`, plaintext!) | `••••` (empty by default until set) | Configurable (Optional) | Update/Remove via **Profile → Modules and Licensing → Set Internal Password** or Forgot flow inside `DeletePasswordModal.jsx`. |

---

## 4. Category 3 — System Module Activation Passcodes

| Vault ID | Credential Name | Application | Purpose & Associated Feature | Exact File Location & Validator | Storage Type | Masked Value | Status | Update Procedure & Impact |
|---|---|---|---|---|---|---|---|---|
| **BB-CRED-008** | License Update / Queue Passcode | Desktop | Required in Profile before opening **Update License Key** modal and queuing/activating keys | `backend/src/routes/auth.js:304,315` (`POST /verify-license-passcode`, `POST /update-license-key`) AND `frontend/src/pages/Profile.jsx:289,2994` | Hardcoded in **both** backend and frontend! | `59••••` (6 digits) | Active (High Risk) | Must update in **both** `auth.js` and `Profile.jsx`, then rebuild frontend + Electron installer. (Or remove frontend hardcode and rely on server verification only.) |
| **BB-CRED-009** | Cloud Analytics Sync Passcode | Desktop | Required to enable, configure, or disable Supabase Cloud Analytics Sync in Profile | `backend/src/routes/cloudSync.js:14,23,69` (`REQUIRED_PASSCODE`) | Hardcoded constant | `77••••` (6 digits) | Active | Update `REQUIRED_PASSCODE` in `cloudSync.js:14` (move to env/bcrypt) and rebuild installer. |
| **BB-CRED-010** | Lodging Module Activation Passcode | Desktop | Required to enable or disable **Lodging (Rooms)** & **Guest Orders** module | `backend/src/routes/hotel.js:344` (`POST /toggle-lodging`) | Hardcoded constant | `86••••` (6 digits) | Active | Update constant in `hotel.js:344` and rebuild installer. Controls `config.json -> lodgingEnabled`. |
| **BB-CRED-011** | Email Report Module Activation Passcode | Desktop | Required to enable or disable **Automated Email Reports** module | `backend/src/routes/hotel.js:554` (`POST /toggle-email-report`) | Hardcoded constant | `72••••` (6 digits) | Active | Update constant in `hotel.js:554` and rebuild installer. Controls `config.json -> emailReportModuleEnabled`. |

> **Audit Note on Passcode-Free Modules:** `toggle-kot`, `toggle-whatsapp-billing`, `toggle-inventory`, `toggle-token-counter`, `toggle-cancel-orders`, and `toggle-multiple-menu` in `hotel.js` do **not** validate any passcode (`passcode` field in body, if sent, is ignored).

---

## 5. Category 4 — Database, Cryptographic & External Service Credentials

| Vault ID | Credential Name | Application | Purpose & Associated Feature | Exact File Location | Storage Type | Masked Value | Status | Update Procedure & Impact |
|---|---|---|---|---|---|---|---|---|
| **BB-CRED-012** | JWT Signing Secret (`JWT_SECRET`) | Desktop Backend | Signs & verifies 50-year (`18250d`) Bearer JWTs for owner/waiter sessions | `backend/.env:2` (`JWT_SECRET=...`) and fallback in `electron/main.js:26`; used in `auth.js:225`, `middleware/auth.js:18`, `profile.js:14` | `.env` + hardcoded fallback in Electron main | `best••••123` / `best••••98765` | Active (Critical Risk) | Rotating invalidates all active tokens (owners/waiters must re-login). Store per-install random secret in secure userData file instead of source fallback. |
| **BB-CRED-013** | License File HMAC-SHA256 Salt | Desktop Licensing | Computes tamper-detection HMAC over `key|expiryDate|type` in `license.txt` | `backend/src/services/licenseService.js:224` (`calculateSignature`) | Hardcoded constant | `Best••••2026` | Active (Critical Risk) | **High impact:** Changing this invalidates all existing `license.txt` signatures on customer PCs unless migration re-signs them on startup. |
| **BB-CRED-014** | Supabase Cloud URL & Anon Key | Desktop + Android (Shared Backend) | Connects to `vejvxpjswlmcsbfiqywp.supabase.co` for `desktop_licenses`, `mobile_licenses`, and Cloud Sync | `licenseService.js:7-8`, `configManager.js:47-48`, `cloudSync.js:37-38`, `backend/config.json:23-24` | Hardcoded defaults + `config.json` | `https://vejv••••.supabase.co` / `eyJhbG••••fcBI` | Active | Rotate Supabase anon key only after updating RLS policies and distributing updated app builds (`configManager.js` auto-heals legacy URLs). |
| **BB-CRED-015** | SMTP / Gmail App Password | Desktop Email Reports | Authenticates `nodemailer` transport for automated daily/weekly/monthly PDF sales emails | `%APPDATA%\bestbill-desktop\config.json` (`emailReportSender`, `emailReportPassword`), `hotel.js:567-625`, `emailReportService.js` | Plaintext JSON in `config.json` | `••••` (user-configured) | Active when enabled | Owner updates in **Profile → Automated Email Reports**. Test immediately via `POST /api/hotel/email-report/test`. |
| **BB-CRED-016** | Cloud Sync Owner Email & Password | Desktop Cloud Sync | Authenticates Desktop POS into Supabase Auth (`hotels`, `daily_analytics`) | `backend/config.json:26-27` (sample committed!) & `%APPDATA%\bestbill-desktop\config.json`; auto-saved on registration (`auth.js:87-88`) | Plaintext JSON in `config.json` | `shub••••@gmail.com` / `Shub••••18` | Active when enabled | Remove `backend/config.json` sample credentials from git; update via **Profile → Online Analytics Sync** (`BB-CRED-009` required). |
| **BB-CRED-017** | Legacy PostgreSQL Env Vars | Legacy / Non-Offline Init | Reads `DATABASE_URL`, `DB_USER`, `DB_HOST`, `DB_PASSWORD`, `DB_NAME` | `backend/src/db/init.js:9-21` | `.env` (unused at runtime) | `Unset` | Inactive in Offline SQLite | Not used by `electron/main.js` or `backend/src/db/db.js` (which forces SQLite at `BESTBILL_DB_PATH`). |

---

## 6. Category 5 & Category 6 — Platform-Specific Access Summary

### Category 5: Desktop-Specific (`d:\BestBill-Offline`)
- **Hardware Machine UUID (`HARDWARE_MACHINE_ID`):** Derived via `wmic cpu get processorid` -> fallback `Get-CimInstance Win32_ComputerSystemProduct` UUID -> fallback literal `DESKTOP_HW_DEFAULT` (`licenseService.js:43-93`), persisted into `%APPDATA%\bestbill-desktop\license.txt` and synced to Supabase `desktop_licenses.device_uuid`.
- **Localhost & LAN Binding:** Express binds `0.0.0.0:5000` (in Electron) or `PORT` from `.env` (`8080` default in `index.js:72`); Electron IPC (`preload.js`) exposes `getLanIp()`, `getLanIps()`, `getBackupPath()` safely via `contextBridge`.
- **Host Hardware Enumeration:** PowerShell `Get-Printer` and `Get-PnpDevice -Class 'Bluetooth'` (`hotel.js:232-288`) expose local printer/Bluetooth names to authenticated owner sessions.

### Category 6: Android-Specific (`d:\BestBill-APK`, `com.bestbill.pos` v1.22 / versionCode 22)

| Vault ID | Credential Name | Application | Purpose & Associated Feature | Exact File Location & Validator | Storage Type | Masked Value | Status | Update Procedure & Impact |
|---|---|---|---|---|---|---|---|---|
| **BB-CRED-ANDR-001** | Android Owner & Waiter Login Passwords | Android APK | Local POS authentication (`owner`, `waiter`) inside `localRouter.js` | `frontend/src/services/localRouter.js` (`/auth/login`, `/auth/register`, `/hotel/waiters` via `bcryptjs`) | SQLite WASM (`bestbill.db -> users`, Base64 persisted) | `$2a$10$••••••` | Active (Unsigned Token) | Login issues unsigned mock bearer token `mock-token-${id}-${role}-${hotelId}-${ts}`; `/auth/forgot-password` (`L297-305`) resets without verification. |
| **BB-CRED-ANDR-002** | Internal Password Master Gate | Android APK | Unlocks **Set Internal Password** modal & resets Billing History / Delete passwords | `frontend/src/services/internalPasswordService.js:3` (`INITIAL_INTERNAL_ACCESS_CODE`) | Hardcoded JS Constant | `90••` (4 digits) | Active (Client-Exposed) | Update `INITIAL_INTERNAL_ACCESS_CODE` in `internalPasswordService.js` and rebuild APK/AAB; compiled into Vite WebView bundle. |
| **BB-CRED-ANDR-003** | License Update Security Passcode | Android APK | Required before opening **Update / Renew License Key** modal in Profile | `frontend/src/pages/Profile.jsx:367` (`handleVerifyLicensePasscode`) | Hardcoded JS Constant | `98••••` (6 digits) | Active (Critical Risk) | Plaintext in compiled Capacitor `assets/` JS bundle. Changing requires editing `Profile.jsx:367` + `LICENSE_AND_PASSCODES_GUIDE.md` and rebuilding APK. |
| **BB-CRED-ANDR-004** | Cloud Sync Admin PIN | Android APK | Required before configuring Supabase **Online Cloud Sync & Analytics** in Profile | `frontend/src/pages/Profile.jsx:1940,1956` (`showCloudSyncPassModal`) | Hardcoded JS Constant | `46••••` (6 digits) | Active (Critical Risk) | Update inline literal in `Profile.jsx:1940,1956` and rebuild APK/AAB. |
| **BB-CRED-ANDR-005** | License HMAC-SHA256 Salt | Android APK | WebCrypto `HMAC-SHA256` over `${key}|${expiryDate}|${type}` for `localStorage` | `frontend/src/services/localLicenseService.js:231-252` (`calculateSignature`) | Hardcoded JS Constant | `Best••••2026` (identical to Desktop) | Active (Critical Risk) | Matches Desktop salt (`BB-CRED-013`). Changing invalidates existing `localStorage` signatures on upgraded phones unless dual-salt migration re-signs them. |
| **BB-CRED-ANDR-006** | Billing History Password | Android APK | Locks **Billing History & Sales Analytics** on every visit until entered | `internalPasswordService.js:17-105`, `localDb.js:211-217`, `BillingHistory.jsx:115-130` | SQLite table `internal_passwords.billing_history_password` (plaintext!) | `••••` (empty by default) | Configurable (Optional) | Runtime-configurable in Profile (requires `BB-CRED-ANDR-002`). Persisted into `bestbill.db`. |
| **BB-CRED-ANDR-007** | Delete Operations Password | Android APK | Gates `DELETE` API routes flagged by `api.js:210-220` (`isProtectedDeleteRoute`) | `internalPasswordService.js`, `api.js`, `DeletePasswordModal.jsx` | SQLite table `internal_passwords.delete_password` (plaintext!) | `••••` (empty by default) | Configurable (Optional) | Runtime-configurable in Profile. Note: enforced in Axios adapter rather than native server, and some inventory/waiter deletes differ. |
| **BB-CRED-ANDR-008** | Cloud Sync Owner Email & Password | Android APK | Authenticates APK into Supabase Cloud Sync (`performCloudSync`) | `frontend/src/pages/Profile.jsx:2002-2004`, `cloudSyncService.js` | Browser/WebView `localStorage` (`cfg_cloud_sync_email`, `cfg_cloud_sync_password`, plaintext!) | `••••` (user-configured) | Active when enabled | Owner enters after `BB-CRED-ANDR-004` PIN. Migrate away from plaintext `localStorage` to encrypted Android Keystore / edge session. |
| **BB-CRED-ANDR-009** | Google Play Upload Keystore & Alias Passwords | Android Build (`d:\BestBill-APK`) | Signs release AAB/APK bundles (`signingConfigs.release`) | `frontend/android/keystore.properties:2-5`, `frontend/android/app/build.gradle:25-43` | Local `.properties` + `.jks` (`D:/BestBill-keys/bestbill-upload.jks`) | `Gg7i••••EL` | Active (Build Secret) | Keep `keystore.properties` and `.jks` strictly offline / in encrypted vault (`BB-CRED-ANDR-009`). Loss of upload key requires Play App Signing key reset request. |

> **Audit Warning — Unused Module Passcodes in `LICENSE_AND_PASSCODES_GUIDE.md`:**  
> `d:\BestBill-APK\LICENSE_AND_PASSCODES_GUIDE.md:19-24` lists 5 module passcodes (`44••••` WhatsApp, `33••••` Token Counter, `77••••` Simple KOT, `55••••` KOT, `11••••` Inventory). Inspection of `Profile.jsx:397-515` and `localRouter.js:1985-2048` confirms **none of those 5 toggles check a passcode in v1.22** — only License Key Update (`98••••`), Cloud Sync (`46••••`), and Internal Password Master Gate (`90••`) enforce passcodes!
>
> **Native Hardware & LAN Mechanisms Verified:**
> - `HardwareTrialPlugin.java`: Anchors trial start epoch via `Settings.Secure.ANDROID_ID` in native `SharedPreferences` (`bestbill_hw_trial_store`, key `hw_first_reg_<androidId>`) so uninstall/data-clear inside WebView cannot reset the 30-day trial without resetting device `ANDROID_ID`.
> - `LocalWebServerPlugin.java`: Runs local embedded HTTP/SSE LAN bridge on port `8080` (`executeApiBridge`) forwarding Waiter browser `/api/*` requests into host WebView's `localRouter.js`.
