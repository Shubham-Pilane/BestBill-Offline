# BestBill POS: Static IP, Network & Captain APK Setup Guide

To ensure that your waiters can always log in and guests can scan the QR code to order without the IP address changing, you must lock the IP address of your host computer and configure the PC, router, and Captain App properly.

---

## Quick Setup Checklist (Short One-Line Steps)

1. **Step 1:** Lock the host PC's IP address using router DHCP reservation or a static IP in Windows (e.g., `192.168.1.200`).
2. **Step 2:** Run `Allow_Port_5000_Firewall.bat` as Administrator on the host PC to allow TCP port `5000` in Windows Firewall.
3. **Step 3:** Set the host PC's Wi-Fi network profile to **Private** in Windows Network Settings.
4. **Step 4:** Set PC Sleep to **Never** and disable Wi-Fi adapter power saving in Device Manager.
5. **Step 5:** Turn **OFF** AP/Client Isolation on the Wi-Fi router and keep PC and phones on the same main Wi-Fi (not Guest Wi-Fi).
6. **Step 6:** Install/update the latest **BestBill Desktop** build (`npm run dist`) and keep it running on the host PC.
7. **Step 7:** In BestBill Desktop, open **Profile Settings → Local Network & Staff Connection**, click **Refresh Network**, select the active LAN IP, and click **Save Configurations**.
8. **Step 8:** In BestBill Desktop, open **Profile Settings → Staff Management** and create waiter/captain login account(s).
9. **Step 9:** Install `BestBill-Captain-v1.0.0.apk` on each waiter's Android phone (allow "Install unknown apps").
10. **Step 10:** On each phone, set **BestBill Captain → Battery → Unrestricted** and turn **OFF** *"Switch to mobile data automatically"* / Battery Saver.
11. **Step 11:** Open **BestBill Captain**, enter **Username**, **Password**, and **Server IP Address** (e.g. `192.168.1.200`), tap **Test Connection**, then tap **Login**.
12. **Step 12:** Place a test order and toggle phone Wi-Fi OFF/ON for 5 seconds to confirm automatic reconnection and instant sync.

---

Here are the detailed steps for the two methods: **Option A (DHCP Address Reservation)** and **Option B (Static IP in Windows)**.

---

## Option A: DHCP Address Reservation (Recommended)
This method configures your Wi-Fi router to always assign the same IP address to your computer. It is the most stable method because it prevents network address conflicts.

### Step 1: Find your computer's Physical (MAC) Address
Every network card has a unique hardware fingerprint called a MAC address. The router uses this to identify your computer.
1. Press the **Windows Key + R** on your keyboard to open the Run dialog.
2. Type `cmd` and press **Enter** to open the Command Prompt.
3. Type the following command and press **Enter**:
   ```bash
   getmac /v
   ```
4. Look for your active connection (Wi-Fi or Ethernet) and note down the **Physical Address** (it will look like `00-1A-2B-3C-4D-5E`).

### Step 2: Log into your Wi-Fi Router
1. Open a web browser (Chrome, Edge, etc.) on your computer.
2. Type your router's gateway address in the URL bar and press **Enter**. The most common router addresses are:
   * **`192.168.1.1`** (TP-Link, Asus, Netgear)
   * **`192.168.0.1`** (D-Link, Tenda)
   * **`192.168.18.1`** / **`192.168.31.1`** (Huawei, Xiaomi)
3. Enter your router's username and password. 
   *(If you haven't changed it, the default login details are usually printed on a sticker underneath your physical router. Common defaults are Username: `admin` / Password: `admin` or blank).*

### Step 3: Configure the Reservation
The menu name varies slightly depending on your router brand:
* **TP-Link**: Go to **Advanced** ➡️ **Network** ➡️ **DHCP Server** ➡️ **Address Reservation**. Click **Add**.
* **D-Link**: Go to **Settings** ➡️ **Network** ➡️ **Dynamic DHCP** ➡️ **Active IP Address Reservation**. Click **Add**.
* **Netgear**: Go to **Advanced** ➡️ **Setup** ➡️ **LAN Setup** ➡️ **Address Reservation**. Click **Add**.
* **Tenda**: Go to **Administration** ➡️ **IP MAC Binding** / **DHCP Client**.

1. Enter your computer's **Physical (MAC) Address** that you found in Step 1.
2. Enter the **IP Address** you want to assign (e.g., `192.168.1.100` or whatever your current IP is).
3. Click **Save** or **Apply**.
4. Restart your router and your computer. Your IP address is now permanently locked!

---

## Option B: Set a Static IP directly in Windows
If you do not know your router's password, you can configure the static IP directly in Windows.

### Step 1: Open Network Connection Properties
1. Open the Windows Start Menu, type **Network Connections**, and click **View network connections**.
2. Right-click on your active network adapter (usually named **Wi-Fi** or **Ethernet**) and select **Properties**.
3. In the list, click on **Internet Protocol Version 4 (TCP/IPv4)** to select it, then click **Properties**.

### Step 2: Configure manual IP settings
1. Change the selection from *Obtain an IP address automatically* to **Use the following IP address**.
2. Fill in the fields with these values (replace `1` with `0` if your router's address is `192.168.0.x`):
   * **IP address**: `192.168.1.200` 
     *(Using `.200` at the end is recommended to avoid conflicts with lower numbers like `.100`, which are automatically given to phones).*
   * **Subnet mask**: `255.255.255.0`
   * **Default gateway**: `192.168.1.1` *(Your Wi-Fi Router's IP address)*
3. Select **Use the following DNS server addresses**:
   * **Preferred DNS server**: `8.8.8.8` *(Google's Fast DNS)*
   * **Alternate DNS server**: `8.8.4.4`
4. Check the box **Validate settings upon exit** and click **OK**.
5. Click **OK** on the parent window. Windows will test the connection. Your IP is now fixed!


---

## Configuring Fixed IP for Wi-Fi / LAN Printers (Crucial for Printing)

Just like the main computer, any **Wi-Fi or LAN thermal receipt/KOT printer** must have a locked (static) IP address. If the router changes the printer's IP address automatically, BestBill will lose connection and kitchen orders (KOTs) or bills will fail to print.

There are **two ways** to lock a printer's IP address:

### Option 1: Router Address Reservation (Highly Recommended)
This is the easiest and most stable method.

1. **Find the Printer's MAC Address & Current IP:**
   * Turn the thermal printer **OFF**.
   * Hold the **Feed** button down and turn the printer **ON**.
   * Keep holding **Feed** for 3–5 seconds until it prints a self-test configuration receipt.
   * Look on the receipt for **MAC Address** (looks like `00:11:22:33:44:55`) and the current **IP Address**.
2. **Log into your Wi-Fi Router** (Follow **Step 2** from *Option A* above).
3. **Add the Reservation:**
   * Go to your router's **Address Reservation** page (Follow **Step 3** from *Option A*).
   * Enter the printer's **MAC Address**.
   * Enter a high IP address to avoid conflicts (e.g., `192.168.1.250` or `192.168.0.250`, matching your network range).
   * Click **Save** and restart both the router and the printer.

---

### Option 2: Set Static IP Directly on the Printer
Most network printers have a built-in configuration webpage where you can set a permanent static IP.

1. Find the printer's current IP address by printing a self-test page (hold **Feed** while turning ON).
2. Open a web browser on your computer and type the printer's current IP address (e.g., `192.168.1.192`) in the address bar, then press **Enter**.
3. Locate the **Configuration / Network / TCP-IP** settings tab.
4. Change the IP configuration from **DHCP / Auto** to **Static / Fixed**.
5. Set your desired static IP address (e.g., `192.168.1.250`) and make sure the **Subnet Mask** is `255.255.255.0` and the **Gateway** matches your router's IP (e.g., `192.168.1.1`).
6. Click **Save / Apply** and restart the printer.
7. Enter this IP in BestBill's printer configuration settings under **Profile Settings**.

---

## Summary Comparison
| Feature | Option A (Router-Based) | Option B (Windows-Based) |
| :--- | :--- | :--- |
| **Setup Time** | 5 mins (Requires router password) | 1 min (No router login needed) |
| **Stability** | **Excellent** (No IP Address Conflicts) | Good (IP conflict possible if setup wrong) |
| **Portability** | **Perfect** (Can connect to other Wi-Fis) | Poor (Must revert to Automatic on other Wi-Fis) |
| **Ease of Use** | Set and forget | Fast to set up immediately |

---

## Detailed Setup Guide: Host PC, BestBill Desktop & Captain App APK

### 1. Host PC (Windows & Wi-Fi Router) — One-Time Setup

1. **Allow TCP Port 5000 in Windows Defender Firewall:**
   - Locate `Allow_Port_5000_Firewall.bat` in the BestBill installation/project folder (`d:\BestBill-Offline\Allow_Port_5000_Firewall.bat`).
   - Right-click the file and choose **Run as administrator**.
   - This removes any duplicate rule and adds an inbound rule allowing TCP port `5000` across network profiles so waiter phones and the Captain APK can reach BestBill Desktop.
2. **Set Windows Wi-Fi Profile to Private:**
   - Open Windows **Settings → Network & internet → Wi-Fi → (connected network name)**.
   - Set **Network profile type** to **Private** (Windows Public profiles restrict LAN connections between devices).
3. **Disable PC Sleep & Wi-Fi Adapter Power Saving:**
   - Open Windows **Settings → System → Power & battery → Screen and sleep** and set PC **Sleep** to **Never** while plugged in.
   - Open **Device Manager → Network adapters → (your Wi-Fi adapter) → Properties → Power Management**.
   - Uncheck **"Allow the computer to turn off this device to save power"** and click **OK**.
4. **Configure Router Settings:**
   - Log into your Wi-Fi router (see Option A above).
   - Ensure **AP Isolation / Client Isolation** is turned **OFF** (this setting blocks phones from talking to the host PC even on the same Wi-Fi).
   - Connect the host PC and all waiter phones to the **same main Wi-Fi network**—do not put phones on a Guest Wi-Fi network.
5. **Lock the Host PC IP Address:**
   - Follow **Option A (Router DHCP Reservation)** or **Option B (Windows Static IP)** above so the host PC IP never changes after a router/PC restart (e.g., `192.168.1.200`).

---

### 2. BestBill Desktop Application Setup

1. **Rebuild / Update the Desktop App (Required for Latest Fixes):**
   - Run `npm run dist` inside `d:\BestBill-Offline` to build the latest desktop installer `.exe` containing the connectivity fixes (65s HTTP keep-alive, `no-store` API headers, Socket.IO room auto-rejoin on reconnect, filtered physical LAN IP detection, and username login support).
   - Install the updated `.exe` on the client PC and restart BestBill Desktop so the server restarts on port `5000`.
   - *Note:* Until the updated desktop build is installed on a client PC, log into the Captain APK using the waiter's **email** address. Once updated, either the waiter's **username (name)** or **email** works.
2. **Select & Save the Active LAN IP:**
   - Log in as **Owner** in BestBill Desktop.
   - Go to **Profile Settings → Local Network & Staff Connection**.
   - Click **Refresh Network**, select your active Wi-Fi/Ethernet IP (e.g., `192.168.1.200` — avoid `127.0.0.1` or `169.254.x.x`), and click **Save Configurations**.
   - Note down this IP address for the Captain App login screen.
3. **Create Waiter / Captain Accounts:**
   - Open **Profile Settings → Staff Management**.
   - Add one or more waiter accounts (Name, Email, and Password).
4. **Keep BestBill Desktop Open:**
   - The host PC acts as the local server for all waiter devices. Keep BestBill Desktop open during operating hours.

---

### 3. BestBill Captain Android APK Setup

The standalone Captain Android app lives at `D:\BestBill-Captain-APK` (completely independent of `d:\BestBill-Offline`, package ID `com.bestbill.captain`, so it can also be installed side-by-side with the main BestBill app `com.bestbill.pos`).

- **Ready-to-install APK:** `D:\BestBill-Captain-APK\BestBill-Captain-v1.0.0.apk`
- **Rebuild script:** `D:\BestBill-Captain-APK\build_captain_apk.ps1`

1. **Install on Each Waiter's Android Phone:**
   - Copy `BestBill-Captain-v1.0.0.apk` to the phone via USB cable, WhatsApp/Telegram (as a document), or Google Drive.
   - Tap the APK file to install it. If prompted, allow **"Install unknown apps"** for your file manager/browser.
2. **Configure Android Network & Battery Settings:**
   - Connect the phone to the **exact same main Wi-Fi** as the host PC.
   - Open Android **Settings → Apps → BestBill Captain → Battery** and select **Unrestricted** (prevents Android from killing the connection when the screen turns off).
   - Keep **Battery Saver** turned OFF during service hours.
   - Turn **OFF** *"Switch to mobile data automatically"* / Wi-Fi Assist in Android Wi-Fi settings if the hotel Wi-Fi has weak or no internet.
3. **First-Time Login (3 Fields Only):**
   - Open **BestBill Captain**.
   - Fill in:
     1. **Username** (waiter's name or email)
     2. **Password**
     3. **Server IP Address** (enter just the IP, e.g., `192.168.1.200` — port `5000` is added automatically and accidental `http://` or `/#/` suffixes are stripped)
   - Tap **Test Connection** and confirm it displays green: `Server online at http://192.168.1.200:5000`.
   - Tap **Login**.
4. **Saved Sessions & Updating the IP Later:**
   - The app securely saves your **Server IP**, **last Username**, and **session token** (`@capacitor/preferences` with Android backup disabled; plaintext passwords are never saved on disk).
   - Reopening the app goes directly to the table dashboard without re-entering credentials.
   - If the host PC's IP ever changes, tap the **gear (Settings) icon** in the top bar of **BestBill Captain**, enter the new IP, tap **Test**, then **Save & Connect**.

---

### 4. Verification & Troubleshooting Checklist

1. **Live sync check:** Add an item to a table on **BestBill Captain** and verify it appears immediately on **BestBill Desktop** (and vice versa).
2. **Wi-Fi recovery check:** Turn phone Wi-Fi OFF for 5 seconds and back ON. The status pill should briefly show `Reconnecting...` and return to `Connected` automatically without logging the waiter out or showing a browser error page.
3. **App restart check:** Close **BestBill Captain** completely and reopen it—confirm it returns straight to the table dashboard.
4. **PC restart check:** Restart the host PC, reopen **BestBill Desktop**, and confirm its LAN IP has not changed and phones reconnect automatically.
5. **About `#/` in browser URLs:** If using the older browser-based URL (e.g., `http://192.168.1.200:5000/#/`), the `#/` is normal React Router hash routing and does **not** cause connection errors. A `"This site can't be reached"` error means the phone cannot reach port `5000` on the PC (check Firewall, Private Wi-Fi profile, AP isolation, static IP mismatch, PC sleep, or phone Battery Saver/mobile data auto-switch).
