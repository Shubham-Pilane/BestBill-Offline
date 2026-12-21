# Router DHCP Reservation Guide (Windows on Automatic DHCP)

This guide covers **only Router DHCP Reservation** — the recommended way to permanently lock IP addresses for your **Host PC**, **Billing Printer**, and **KOT Printer** while keeping **Windows network settings on Automatic (DHCP)** so client internet connections do not disconnect or suffer IP conflicts.

---

## What Is Router DHCP Reservation?

Normally, a Wi-Fi router temporarily leases random IP addresses to connected devices. With **DHCP Reservation**:

- **Windows stays on Automatic (DHCP)** for both **IP address** and **DNS**.
- You save each device's unique hardware fingerprint (**MAC Address**) inside the **Wi-Fi router** and pair it with a fixed IP address.
- Every time the PC or printer restarts or reconnects, the router recognizes its MAC address and hands it the **exact same IP address**, along with the correct **Default Gateway**, **Subnet Mask**, and working **ISP DNS**.

```mermaid
flowchart LR
    PC["Host PC (Windows: Automatic DHCP)"] -->|"Sends MAC Address"| R["Wi-Fi Router (Reservation Table)"]
    P1["Billing Printer (DHCP)"] -->|"Sends MAC Address"| R
    P2["KOT Printer (DHCP)"] -->|"Sends MAC Address"| R
    R -->|"Always gives .200 + Gateway + DNS"| PC
    R -->|"Always gives .250"| P1
    R -->|"Always gives .251"| P2
    PH["Phones / Guests (DHCP)"] -->|"Get .10 to .199 (Never collide)"| R
```

> **Key Rule:** When Router DHCP Reservation is used, Windows `ipconfig /all` **must** show `DHCP Enabled . . . : Yes`. Do **not** set a manual Static IP in Windows.

---

## 1. Values You Need to Collect (Before Opening the Router)

| # | Value Needed | Example | Where to Find It |
| :- | :--- | :--- | :--- |
| 1 | **Router IP (Default Gateway)** | `192.168.1.1` | `ipconfig` on Host PC (or sticker under router) |
| 2 | **Subnet / Network Prefix** | `192.168.1.x` | First 3 numbers of the Default Gateway |
| 3 | **Router Admin URL, Username & Password** | `http://192.168.1.1` / `admin` / `admin` | Sticker underneath or on the back of the router |
| 4 | **Current DHCP Pool Range** | `192.168.1.100` – `192.168.1.199` | Inside Router DHCP Server settings |
| 5 | **Host PC MAC Address** (active adapter) | `A4-3B-7C-12-9F-08` | `getmac /v` or `ipconfig /all` |
| 6 | **Billing Printer MAC Address** *(if LAN/Wi-Fi)* | `00-11-22-33-44-55` | Printer self-test slip (hold `FEED` on power ON) |
| 7 | **KOT Printer MAC Address** *(if LAN/Wi-Fi)* | `00-11-22-33-44-66` | Printer self-test slip (hold `FEED` on power ON) |
| 8 | **Chosen Fixed IPs** (must match subnet) | PC `.200`, Bill `.250`, KOT `.251` | Chosen safely outside the phone DHCP range |

---

## 2. How to Find Every Value

### A. Find the Router IP (Default Gateway) & Active Subnet

1. Press **`Win + R`**, type `cmd`, and press **Enter**.
2. Run:
   ```cmd
   ipconfig
   ```
3. Look for the **active** adapter you are connected to (**Wireless LAN adapter Wi-Fi** or **Ethernet adapter Ethernet**).
4. Ignore any adapter where **Default Gateway** is blank or shows `Media disconnected`.

**Example output:**
```text
Wireless LAN adapter Wi-Fi:
   IPv4 Address. . . . . . . . . . . : 192.168.1.108
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.1.1
```

- **Router IP (Default Gateway):** `192.168.1.1`
- **Your Network Prefix (Subnet):** `192.168.1.x` *(always match these first 3 numbers!)*

> If your Default Gateway is `192.168.0.1`, your prefix is `192.168.0.x`.  
> If it is `192.168.29.1` (common on JioFiber), your prefix is `192.168.29.x`.

---

### B. Find the Host PC's MAC Address (Physical Address)

1. In the same Command Prompt window, run:
   ```cmd
   ipconfig /all
   ```
2. Scroll to your **active** adapter (**Wireless LAN adapter Wi-Fi** if using Wi-Fi, or **Ethernet adapter Ethernet** if using a LAN cable).
   - Verify it is the same adapter that displays the **Default Gateway** from Step A.
   - Ignore Bluetooth, VirtualBox, VMware, Hyper-V, WSL, Hotspot (`Wi-Fi Direct Virtual Adapter`), or `Media disconnected` adapters.
3. Read the **Physical Address** line:
   ```text
   Wireless LAN adapter Wi-Fi:
      Description . . . . . . . . . . . : Intel(R) Wi-Fi 6 AX201
      Physical Address. . . . . . . . . : A4-3B-7C-12-9F-08
      DHCP Enabled. . . . . . . . . . . : Yes
      IPv4 Address. . . . . . . . . . . : 192.168.1.108(Preferred)
      Default Gateway . . . . . . . . . : 192.168.1.1
   ```
4. **Alternative quick command:**
   ```cmd
   getmac /v
   ```
   Match the **Connection Name** (`Wi-Fi` or `Ethernet`) and copy the **Physical Address** (`XX-XX-XX-XX-XX-XX`).

> **Important (Laptops):** Wi-Fi and Ethernet have **two different MAC addresses**. Reserve the MAC address of whichever connection the PC actually uses every day. If the PC uses a LAN cable, reserve the Ethernet MAC.

> **Important (Windows 11 "Random hardware addresses"):**  
> Before reserving a Wi-Fi MAC, go to **Windows Settings → Network & internet → Wi-Fi → (connected Wi-Fi name) properties** and make sure **Random hardware addresses** is set to **Off**. If it is On, Windows changes its MAC address and the router will stop recognizing the reservation.

---

### C. Find the Billing & KOT Printer MAC Addresses (LAN / Wi-Fi Printers)

Repeat this once for each network thermal printer:

1. Turn the printer **OFF**.
2. Press and hold the **`FEED`** button.
3. While holding **`FEED`**, turn the printer **ON**.
4. Keep holding **`FEED`** for **3–5 seconds**, then release it. The printer will print a **self-test configuration slip**.
5. Find these two lines on the printed slip:
   - **MAC Address** (format like `00:11:22:33:44:55` or `00-11-22-33-44-55`)
   - **Current IP Address** (just for reference)
6. Label each slip immediately with a pen (**Billing Printer** / **KOT Printer**) so you do not swap their MAC addresses.

---

### D. Find the Router Admin Login Credentials

1. Check the **sticker on the underside or back** of the Wi-Fi router. It usually prints:
   - **Login URL / IP** (e.g. `192.168.1.1`, `192.168.0.1`, `tplinkwifi.net`)
   - **Default Username** (commonly `admin`)
   - **Default Password** (commonly `admin`, blank, or a unique printed password)
2. Common gateway IPs by brand/ISP if the sticker is worn off:

| Brand / ISP | Common Router IP |
| :--- | :--- |
| TP-Link / Asus / Netgear / Mercusys | `192.168.1.1` or `192.168.0.1` |
| D-Link / Tenda | `192.168.0.1` |
| JioFiber | `192.168.29.1` |
| Airtel Xstream / Nokia / Huawei | `192.168.1.1` or `192.168.18.1` |
| Mi / Xiaomi | `192.168.31.1` |

*(If the client or ISP technician changed the router password, ask them for it. Do **not** factory-reset the router unless you have the ISP PPPoE/internet credentials ready, because resetting wipes their internet setup.)*

---

### E. Find (and Optionally Adjust) the Router's DHCP Pool Range

Once logged into the router's **DHCP Server** page, you will see:

- **Start IP Address** (e.g. `192.168.1.100` or `192.168.1.2`)
- **End IP Address** (e.g. `192.168.1.199` or `192.168.1.254`)

**Best Practice (If Editable):**
Set the automatic DHCP pool to end at **`.199`** (for example: `.10` to `.199` or `.100` to `.199`). That leaves **`.200` to `.254`** completely free for reserved devices — no customer phone or smart TV will ever be handed those numbers.

*(On routers that allow reserving IPs **inside** the pool, reserving `.200`, `.250`, `.251` is still safe because the router marks them reserved and stops leasing them to other devices. On stricter routers that reject reservations outside the pool, pick high unused numbers inside the allowed range, like `.200`, `.220`, `.230`, or expand the End IP first.)*

---

## 3. Exact Values to Enter in the Router

Replace the third number (`X`) with your router's subnet from Section 2A!

### Recommended Reservation Entries

| Device | Name / Description *(if asked)* | MAC Address to Enter | IP Address to Enter | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Host PC (BestBill Desktop)** | `BestBill-PC` | Host PC active MAC | `192.168.X.200` | Enabled |
| **Printer 1 — Billing** | `Bill-Printer` | Billing Printer MAC | `192.168.X.250` | Enabled |
| **Printer 2 — Kitchen (KOT)** | `KOT-Printer` | KOT Printer MAC | `192.168.X.251` | Enabled |

### Worked Examples by Common Router Subnets

| If Router IP (Gateway) Is... | Host PC Reserved IP | Billing Printer IP | KOT Printer IP | Recommended DHCP Pool |
| :--- | :--- | :--- | :--- | :--- |
| **`192.168.1.1`** (TP-Link, Airtel, Asus) | `192.168.1.200` | `192.168.1.250` | `192.168.1.251` | `.10` – `.199` |
| **`192.168.0.1`** (D-Link, Tenda, TP-Link) | `192.168.0.200` | `192.168.0.250` | `192.168.0.251` | `.10` – `.199` |
| **`192.168.29.1`** (JioFiber) | `192.168.29.200` | `192.168.29.250` | `192.168.29.251` | `.10` – `.199` |
| **`192.168.18.1`** (Huawei / ISP fiber) | `192.168.18.200` | `192.168.18.250` | `192.168.18.251` | `.10` – `.199` |
| **`192.168.31.1`** (Xiaomi / Mi) | `192.168.31.200` | `192.168.31.250` | `192.168.31.251` | `.10` – `.199` |

> **MAC Address Format Note:** Different router brands accept different separators:
> - **Colons:** `A4:3B:7C:12:9F:08` *(TP-Link modern UI, Asus, Netgear, Tenda)*
> - **Dashes:** `A4-3B-7C-12-9F-08` *(older TP-Link, Windows `ipconfig /all`)*
> - **No separator:** `A43B7C129F08` *(some D-Link/ISP boxes)*  
> Match the example placeholder shown inside the router's input box.

---

## 4. Step-by-Step Setup Procedure

### Step 1: Set Windows Back to Automatic (DHCP)

If a manual Static IP was previously configured on the client PC (which causes disconnects), remove it first:

**Windows 11 / 10 Settings:**
1. Press **`Win + I`** → **Network & internet** → **Wi-Fi** *(or **Ethernet** if using LAN cable)*.
2. Click your connected network name → **Hardware properties** *(or Wi-Fi properties)*.
3. Scroll to **IP assignment** → click **Edit** → choose **Automatic (DHCP)** → **Save**.
4. Scroll to **DNS server assignment** → click **Edit** → choose **Automatic (DHCP)** → **Save**.
5. On Wi-Fi, verify **Random hardware addresses** is set to **Off**.

**Classic Control Panel (`ncpa.cpl`) — alternative:**
1. Press **`Win + R`**, type `ncpa.cpl`, press **Enter**.
2. Right-click the active **Wi-Fi** or **Ethernet** adapter → **Properties**.
3. Double-click **Internet Protocol Version 4 (TCP/IPv4)**.
4. Select **Obtain an IP address automatically**.
5. Select **Obtain DNS server address automatically**.
6. Click **OK** → **OK**.

---

### Step 2: Gather Router IP, Credentials & MAC Addresses

Follow **Section 2** above and write down:
- Router IP (Default Gateway)
- Router Username & Password
- Host PC active MAC address
- Billing Printer MAC address
- KOT Printer MAC address

---

### Step 3: Log Into the Wi-Fi Router

1. Connect the PC to the client's main Wi-Fi (or Ethernet).
2. Open Chrome or Edge.
3. Type **`http://<Router-IP>`** in the address bar (for example, `http://192.168.1.1`) and press **Enter**.
   - If the browser shows *"Your connection is not private"*, click **Advanced → Proceed to 192.168.x.x (unsafe)** — normal for local routers.
4. Enter the router **Username** and **Password** and sign in.

---

### Step 4: Navigate to DHCP Reservation (By Router Brand)

The menu name differs slightly across brands, but it is always under **LAN** or **DHCP**:

| Router Brand | Menu Path |
| :--- | :--- |
| **TP-Link (New Blue/Teal UI)** | **Advanced** → **Network** → **DHCP Server** → **Address Reservation** → **Add** |
| **TP-Link (Older Green UI)** | **DHCP** → **Address Reservation** → **Add New** |
| **D-Link** | **Settings** → **Network** → **Dynamic DHCP** *(or IPv4)* → **DHCP Reservations / Active IP Address Reservation** → **Add** |
| **Netgear** | **Advanced** → **Setup** → **LAN Setup** → **Address Reservation** → **Add** |
| **Tenda** | **Administration / Advanced** → **LAN Settings / DHCP Server** → **IP MAC Binding / Static IP Reservation** → **Add** |
| **Asus** | **LAN** → **DHCP Server** → **Manually Assigned IP around the DHCP list** (`Yes`) → **Add (`+`)** |
| **Mercusys** | **Advanced** → **Network** → **DHCP Server** → **Address Reservation** → **Add** |
| **JioFiber** | **Network** → **LAN** → **IPv4 Reserved IPs / Static DHCP Lease** → **Add** |
| **Airtel / Nokia / Huawei** | **Network / Advanced** → **LAN** → **DHCP Static IP Configuration / DHCP Binding** → **New** |
| **Xiaomi / Mi** | **Settings** → **Advanced** → **DHCP Static IP Allocation** → **Add** |

*(Some routers also show a **Scan / Select from Connected Devices** button — you can pick the device directly from the list, verify the MAC address matches your note, and just type the reserved IP!)*

---

### Step 5: Check DHCP Pool & Add Each Reservation

1. On the **DHCP Server** page, check **Start IP** and **End IP**.
   - Optionally change **End IP** to `192.168.X.199` (only if the router allows reserving outside the pool; otherwise keep `.254` and choose high numbers inside the pool).
2. Under **Address Reservation**, click **Add** and enter **Entry 1 (Host PC)**:
   - **Description / Name:** `BestBill-PC` *(if field exists)*
   - **MAC Address:** *(Host PC active MAC address)*
   - **IP Address / Reserved IP:** `192.168.X.200`
   - **Status / Enable:** **Enabled / Checked**
   - Click **Save / Apply**.
3. Repeat **Add** for **Entry 2 (Billing Printer)**:
   - **Description / Name:** `Bill-Printer`
   - **MAC Address:** *(Billing Printer MAC address)*
   - **IP Address:** `192.168.X.250`
   - **Status:** **Enabled** → **Save / Apply**.
4. Repeat **Add** for **Entry 3 (KOT Printer)**:
   - **Description / Name:** `KOT-Printer`
   - **MAC Address:** *(KOT Printer MAC address)*
   - **IP Address:** `192.168.X.251`
   - **Status:** **Enabled** → **Save / Apply**.
5. Make sure all **3 entries** appear in the saved table as **Enabled** (and make sure none share the same IP or MAC).

---

### Step 6: Save, Reboot Router & Refresh Devices

1. If the router has a separate **Apply / Save Settings** button at the bottom of the page, click it.
2. **Reboot the router** (via the router web UI **System → Reboot** or unplug power for **10 seconds** and plug back in).
3. Wait **1–2 minutes** until the router Wi-Fi and internet LEDs are stable.
4. **Refresh the Host PC's IP** (either **restart the PC**, or run these two commands in Command Prompt):
   ```cmd
   ipconfig /release
   ipconfig /renew
   ```
5. **Restart both printers** (turn OFF, wait 5 seconds, turn ON) so they request their new reserved IPs from the router.

---

### Step 7: Verify Everything Worked (Mandatory Check)

Run these 4 quick checks before leaving the client site:

1. **Verify Host PC got the reserved IP AND stayed on DHCP:**
   ```cmd
   ipconfig /all
   ```
   Confirm all 4 lines on your active adapter:
   - `DHCP Enabled . . . . . . . . . . . : Yes` ✅
   - `IPv4 Address . . . . . . . . . . . : 192.168.X.200(Preferred)` ✅
   - `Default Gateway . . . . . . . . . : 192.168.X.1` ✅
   - `DNS Servers . . . . . . . . . . . :` *(automatically populated by router)* ✅

2. **Verify internet is stable:**
   ```cmd
   ping 8.8.8.8 -n 4
   ping google.com -n 4
   ```
   Both should reply with `0% loss`.

3. **Verify both printers got their reserved IPs:**
   - Print a **self-test slip** on each printer (hold `FEED` while turning ON) and confirm:
     - Billing Printer shows `192.168.X.250`
     - KOT Printer shows `192.168.X.251`
   - Or ping them from Command Prompt:
     ```cmd
     ping 192.168.X.250 -n 2
     ping 192.168.X.251 -n 2
     ```

4. **Reboot test:**
   - Restart the **Host PC** one time (or disconnect/reconnect Wi-Fi) and confirm `ipconfig` still shows `192.168.X.200` with working internet.

---

## 5. Common Mistakes & Troubleshooting

| Problem | Cause | Exact Fix |
| :--- | :--- | :--- |
| Router says **"Invalid MAC Address"** | Wrong separator (`-` vs `:`) or typo (`O` instead of `0`) | Re-check exact hex digits (`0–9`, `A–F` only) and match the router's placeholder format (`:` or `-` or none). |
| Router says **"IP address not in subnet / pool"** | Third octet doesn't match Gateway, OR router forces reservations inside DHCP pool | Match the first 3 numbers of Default Gateway. If required by router, keep the reserved IP inside its Start–End range. |
| PC still gets an **old IP** after adding reservation | Old DHCP lease is still cached on the PC/router | Reboot the router, then run `ipconfig /release` & `ipconfig /renew` (or restart PC). |
| PC gets a **different IP later** on Wi-Fi | Windows **Random hardware addresses** is turned ON, or PC switched to Ethernet | Turn **Off** *Random hardware addresses* in Windows Wi-Fi properties. Reserve both MACs only if using both? No — use **different** IPs if both are active; normally keep only one connected. |
| Reservation works on Wi-Fi but not LAN cable | Wi-Fi and Ethernet have different MAC addresses | Check `ipconfig /all` on the adapter actually plugged in / connected and update the reservation with that adapter's MAC. |
| **Client has 2 routers / Mesh / Extender** | Reservation was added on a secondary extender or wrong box | Always add DHCP reservation on the **main router** running the DHCP Server (the IP shown as **Default Gateway** in `ipconfig`). |
| **Device has IP conflict on first boot** | Another phone was already leasing `.200` right before you saved | Reboot the **entire router** so all temporary leases reset; then turn ON PC & printers first. |
| **Printer IP didn't change to `.250` / `.251`** | Printer itself has a manual Static IP set on it (not DHCP) | Open the printer's old IP in a browser → **Network / TCP-IP** → switch it back to **DHCP / Auto**, Save & restart the printer so it obeys the router's reservation. |
| **Router won't open in browser** | PC is on mobile hotspot, wrong IP, or HTTPS redirect | Confirm PC is on client Wi-Fi and open the exact **Default Gateway** printed by `ipconfig` using `http://`. |

---

## 6. Client Site Record Sheet (Save After Setup)

| Field | Client Value |
| :--- | :--- |
| **Client / Hotel Name** | |
| **Router Brand & Model** | |
| **Router IP (Default Gateway)** | |
| **Router Admin Login (User / Pass)** | |
| **DHCP Pool Range (Start – End)** | |
| **Host PC Connection Type** | `Wi-Fi` / `Ethernet` |
| **Host PC MAC Address** | |
| **Host PC Reserved IP** | |
| **Billing Printer MAC → Reserved IP** | `__________ → __________` |
| **KOT Printer MAC → Reserved IP** | `__________ → __________` |
| **Windows DHCP Enabled Verified?** | `Yes` ☐ |
| **Internet Ping Verified (`0% loss`)?** | `Yes` ☐ |
