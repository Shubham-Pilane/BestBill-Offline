# BestBill Software Ecosystem — Developer Maintenance Guide

> **Audience:** Authorized BestBill Developers & Operations Engineers  
> **Version:** 2.0.0 | **Date:** 2026-12-15  
> **Scope:** BestBill Desktop (`d:\BestBill-Offline`, v1.0.8) and BestBill Android APK (`d:\BestBill-APK`, v1.22).

---

## 1. Pre-Change Safety & Backup Checklist (Mandatory)

Before updating any license key table, passcode, cryptographic secret, or database schema:
1. **Back up local production state** via `POST /api/hotel/backup` or copy `%APPDATA%\bestbill-desktop\bestbill.db`, `config.json`, and `license.txt`.
2. **Tag/branch git** cleanly (`git checkout -b release/...`) so changes are atomic and reversible.
3. **Verify impact scope** (source rebuild + Electron NSIS installer rebuild vs runtime `config.json` update).
4. **Never commit secrets**: ensure `backend/config.json`, `backend/.env`, `license.txt`, and `bestbill.db` are excluded from version control and installer bundles (`package.json -> build.files`).

---

## 2. How to Update License Keys (Operations 1–6)

### 2.1 Desktop Monthly Keys (`12 Slots`)
- **File:** `backend/src/services/licenseService.js` (`MONTHLY_KEYS`, lines 177–190)
- **Function:** `validateKeyFormat()` (lines 270–292), `setLicenseKey()` (lines 488–546)
- **Requires Rebuild?** **Yes** (code change + Electron NSIS build).
- **Procedure:**
  1. Generate unique 10-character alphanumeric keys in your offline key vault (`BB-LIC-DESK-M01`..`M12`).
  2. Replace values in `MONTHLY_KEYS[0..11]`.
  3. **Optional hardening fix:** Change `validateKeyFormat` / `setLicenseKey` to require `trimmedKey === MONTHLY_KEYS[currentMonth]` only (instead of `Object.values(...).includes(...)`) if strict month-locking is desired.
  4. **Test:** Run a verification script calling `setLicenseKey(newKey)` against a temp `BESTBILL_DB_PATH`, assert `getLicenseDetails().type === 'monthly'` and `isValid === true`, and confirm `calculateSignature()` matches.

### 2.2 Desktop Yearly Keys (`10 Defined -> Fix to 12 Slots`)
- **File:** `backend/src/services/licenseService.js` (`YEARLY_KEYS`, lines 192–203)
- **Current Gap:** Only indices `0..9` (`currentYear % 10`) exist; slots `11` and `12` are missing.
- **Requires Rebuild?** **Yes**.
- **Procedure:**
  1. Populate `YEARLY_KEYS[0..9]` (and add slots `10`, `11` if switching to 12-month indexing or explicit multi-year map).
  2. Test `setLicenseKey()` with `+365 days` expiry check and `updateOrQueueLicenseKey()` when an active license exists.

### 2.3 Desktop Permanent / Lifetime Keys (`12 Slots`)
- **File:** `backend/src/services/licenseService.js` (`PERMANENT_KEYS`, lines 205–218)
- **Consistency Fix Needed:** `license_activation_guide.md` (`L81, L94, L113, L116`) references `X7P9K2M8Q4` (uppercase) as lifetime, whereas `licenseService.js:178` defines `X7p9K2m8Q4` as Monthly (Jan). Align documentation and case handling before distributing keys.
- **Validation:** Assert `getLicenseDetails().expiresAt === '2099-12-31T23:59:59.999Z'`.

### 2.4 Customer-Side License Renewal (Without App Rebuild)
- **API:** `POST /api/auth/update-license-key` (`backend/src/routes/auth.js:312-331`) via **Profile → Modules and Licensing → Update License Key**.
- **Behavior:** If an active paid plan is running, the new key is stored in `QUEUED_KEY` / `QUEUED_TYPE` / `QUEUED_SIGNATURE` inside `%APPDATA%\bestbill-desktop\license.txt` and automatically promoted on expiry (`licenseService.js:358-401`).

### 2.5 Android APK Monthly, Yearly & Permanent Keys (Operations 4–6)
- **Repository:** `d:\BestBill-APK` (`com.bestbill.pos`, `versionCode 22`, `v1.22`)
- **File:** `frontend/src/services/localLicenseService.js` (`MONTHLY_KEYS` 12/12 12-char, `YEARLY_KEYS` 10/12 `0..9` 10-char, `PERMANENT_KEYS` 12/12 10-char, lines 185–226)
- **Validation Functions:** `validateKeyFormat()`, `setLicenseKey()`, `getLicenseDetails()`, `calculateSignature()` (WebCrypto `HMAC-SHA256`, lines 231–252)
- **Key Differences vs Desktop:**
  - **Strict Date Locking:** Android `MONTHLY_KEYS` and `PERMANENT_KEYS` strictly check `trimmedKey === POOL[currentMonth]` and `YEARLY_KEYS` strictly checks `trimmedKey === YEARLY_KEYS[currentYear % 10]`. Keys from other months fail!
  - **12-Char Monthly Keys:** Android monthly keys are 12 characters (unlike Desktop 10-char keys).
  - **Guide Mismatch Fix Required:** Update `d:\BestBill-APK\LICENSE_AND_PASSCODES_GUIDE.md` before issuing customer keys (it currently truncates monthly keys to 10 chars and lists wrong uppercase permanent keys).
  - **Yearly Gap:** Add indices `10` and `11` to `YEARLY_KEYS` if 12 yearly slots are required.
- **Procedure:**
  1. Edit `MONTHLY_KEYS`, `YEARLY_KEYS`, or `PERMANENT_KEYS` in `frontend/src/services/localLicenseService.js`.
  2. Synchronize `LICENSE_AND_PASSCODES_GUIDE.md` and `BestBill_License_Management.xlsx`.
  3. Build web bundle (`npm run build`), sync Capacitor (`npx cap sync android`), verify `keystore.properties` (`D:/BestBill-keys/bestbill-upload.jks`, Vault `BB-CRED-ANDR-009`), and run `./gradlew bundleRelease` / `assembleRelease`.
  4. Test offline activation, date rollover, 30-day hardware trial (`HardwareTrialPlugin.java`), and Supabase `mobile_licenses` sync on an Android emulator/device.

---

## 3. How to Modify Internal & System Passwords (Operations 7–10)

### 3.1 User-Configurable Internal Passwords (Billing History & Delete — Runtime Update)
- **No rebuild required.** Updated live in `%APPDATA%\bestbill-desktop\config.json` (`billingHistoryPassword`, `deletePassword`).
- **UI Path:** `Profile Settings → Modules and Licensing → Set Internal Password` (`Profile.jsx:3165-3522`).
- **API Endpoints (`backend/src/routes/hotel.js:753-889`):**
  - `POST /api/hotel/internal-passwords/verify-master` (verifies `INTERNAL_PASSWORD_MASTER`, Vault `BB-CRED-005`).
  - `POST /api/hotel/internal-passwords/save` (updates/resets `billingHistoryPassword` or `deletePassword`).
  - `POST /api/hotel/internal-passwords/remove` (removes protection after confirming current password).
  - `POST /api/hotel/internal-passwords/verify` (runtime check for Billing History & `DeletePasswordModal.jsx`).
- **Validation Test:** Verify `GET /history` locks when set, and `DELETE /api/menu/items/:id` returns HTTP `400` `{ requiresDeletePassword: true }` without `x-delete-password` header.

### 3.2 Master Internal Gate & Module Passcodes (Source Code — Rebuild Required)
| Credential | Vault ID | Backend File | Frontend File | Rebuild Needed? |
|---|---|---|---|---|
| Internal Password Master Gate | `BB-CRED-005` | `backend/src/routes/hotel.js:753` | None (server verified) | Backend / Electron |
| License Update Passcode | `BB-CRED-008` | `backend/src/routes/auth.js:304,315` | `frontend/src/pages/Profile.jsx:289,2994` | Frontend + Electron |
| Cloud Sync Passcode | `BB-CRED-009` | `backend/src/routes/cloudSync.js:14` | None (server verified) | Backend / Electron |
| Lodging Toggle Passcode | `BB-CRED-010` | `backend/src/routes/hotel.js:344` | None (server verified) | Backend / Electron |
| Email Report Toggle Passcode | `BB-CRED-011` | `backend/src/routes/hotel.js:554` | None (server verified) | Backend / Electron |

> **Recommended Refactor:** Remove hardcoded client-side comparison in Desktop `Profile.jsx:2994` and delegate solely to `POST /api/auth/verify-license-passcode`; in Android APK, move PIN checks (`Profile.jsx:367` License `98••••`, `Profile.jsx:1940` Cloud Sync `46••••`, `internalPasswordService.js:3` Master `90••`) out of client JS constants and align or remove legacy module passcodes documented in `LICENSE_AND_PASSCODES_GUIDE.md`.

### 3.3 Android APK Password & Credential Modification Map
| Credential | Vault ID | File Location | Storage Mechanism | Rebuild Needed? |
|---|---|---|---|---|
| Internal Password Master Gate | `BB-CRED-ANDR-002` | `frontend/src/services/internalPasswordService.js:3` | Hardcoded JS constant | Web + APK/AAB |
| License Update Passcode | `BB-CRED-ANDR-003` | `frontend/src/pages/Profile.jsx:367` | Hardcoded JS constant | Web + APK/AAB |
| Cloud Sync Admin PIN | `BB-CRED-ANDR-004` | `frontend/src/pages/Profile.jsx:1940,1956` | Hardcoded JS constant | Web + APK/AAB |
| Billing History & Delete Locks | `BB-CRED-ANDR-006..007` | `internalPasswordService.js`, `localDb.js -> internal_passwords` | Runtime SQLite columns | No (Runtime UI) |
| Play Store Upload Keystore | `BB-CRED-ANDR-009` | `frontend/android/keystore.properties` (`D:/BestBill-keys/bestbill-upload.jks`) | Local properties + JKS | Signing only (Keep offline!) |

### 3.4 Shared Backend Credentials (JWT, HMAC Salt, Supabase)
- **JWT Secret (`BB-CRED-012`):** Set `JWT_SECRET` in Desktop `backend/.env` and update `electron/main.js:26` fallback (better: generate per-device secret on first boot into `userData`). Note: Android APK does **not** verify JWTs; it uses unsigned `mock-token-*` strings in `localRouter.js:64-86`. **Risk on Desktop:** Rotating forces re-login on desktop & LAN captain browsers.
- **HMAC Salt (`BB-CRED-013` / `BB-CRED-ANDR-005`):** Both Desktop (`licenseService.js:224`) and Android (`localLicenseService.js:235`) share `'BestBill••••2026'`. **Risk:** Rotating breaks every existing customer's `license.txt` or Android `localStorage` signature unless a dual-salt migration re-signs active licenses.
- **Supabase (`BB-CRED-014`):** Shared project URL + Anon Key across Desktop and Android (`supabaseClient.js:8-9`). Keep `configManager.js` auto-heal check synced with any domain change.

---

## 4. Troubleshooting Common Issues

1. **Offline 30-Day Suspension (`OFFLINE_SUSPENDED`):** Connect PC/phone to the internet and restart or wait up to 1 minute (Desktop `index.js`) or trigger `@capacitor/network` reconnect (Android `AuthContext.jsx`) to refresh `LAST_INTERNET_VERIFICATION_DATE`.
2. **Hardware Access Revoked (`SERVICE_BLOCKED`):** Check `desktop_licenses.is_active` (Desktop `HARDWARE_MACHINE_ID`) or `mobile_licenses.is_active` (Android `ANDROID_ID`) in Supabase / Vendor Admin Portal.
3. **Database Schema / Migration Failures on Old Upgrades:** Desktop `backend/src/db/migrate.js` and Android `frontend/src/db/localDb.js` both run idempotent `ALTER TABLE` statements cleanly on startup (catching duplicate column errors). Always run `POST /api/hotel/backup` (Desktop) before manual DB edits. Also monitor Android Base64 export size for `localStorage` quota fallback (`bestbill_db` in `localDb.js:76`).
4. **Printer / Devanagari Output Issues:** Desktop printer settings live in `config.json -> printers.billing` and `printers.kitchen`. Android Bluetooth printer MAC & paper size (`58mm`/`80mm`) live in `localStorage` (`cfg_bluetooth_mac`, `cfg_bluetooth_mac_kot`, `cfg_printer_size`). Test Desktop with `POST /api/hotel/test-print` or Android Profile Test Print buttons.
5. **Android License Activation Rejected Even With Guide Key:** Verify the key in `localLicenseService.js` rather than `LICENSE_AND_PASSCODES_GUIDE.md` — Android requires exact current-month 12-char Monthly keys, exact year-digit Yearly keys, and the `G2bX••••w9`..`Y2qC••••n1` Permanent pool.
