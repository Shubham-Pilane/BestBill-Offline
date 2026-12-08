/**
 * Test Print Script for Medium vs Large (25% bigger) Thermal Print Sizes.
 *
 * Usage:
 *   node test_print_sizes.js [both|medium|large|kot] [printerName]
 *
 * Examples:
 *   node test_print_sizes.js              -> Prints Medium Bill + Large (25%) Bill + Large (25%) KOT
 *   node test_print_sizes.js large        -> Prints only Large (25%) Bill + Large (25%) KOT
 *   node test_print_sizes.js medium       -> Prints only Medium Bill + Medium KOT
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');

// Point BESTBILL_DB_PATH to BestBill AppData so configManager reads the live printer settings
const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
const desktopCfg = path.join(appData, 'BestBill', 'config.json');
const fallbackCfg = path.join(appData, 'bestbill-desktop', 'config.json');
if (!process.env.BESTBILL_DB_PATH) {
  const chosenDir = fs.existsSync(desktopCfg) ? path.dirname(desktopCfg) : path.dirname(fallbackCfg);
  process.env.BESTBILL_DB_PATH = path.join(chosenDir, 'bestbill.db');
}

const configManager = require('./backend/src/config/configManager');
const printFormatter = require('./backend/src/services/printFormatter');

const mode = (process.argv[2] || 'both').toLowerCase();
const argPrinter = process.argv[3] || '';

function resolveWindowsPrinter(preferredName) {
  if (process.platform !== 'win32') return preferredName || '';
  try {
    const out = execSync(
      'powershell -NoProfile -Command "Get-CimInstance -ClassName Win32_Printer | Select-Object Name, PortName, Default, WorkOffline | ConvertTo-Json"',
      { encoding: 'utf8' }
    ).trim();
    const raw = JSON.parse(out || '[]');
    const printers = Array.isArray(raw) ? raw : [raw];

    // Exclude virtual FILE:/nul:/OneNote ports when auto-selecting
    const physical = printers.filter(
      p => p && p.Name && !/^(FILE:|nul:|Microsoft\.Office\.OneNote)/i.test(String(p.PortName || ''))
    );

    if (preferredName) {
      const exactPhysical = physical.find(p => p.Name.toLowerCase() === preferredName.toLowerCase());
      if (exactPhysical) return exactPhysical.Name;
      const partialPhysical = physical.find(p => p.Name.toLowerCase().includes(preferredName.toLowerCase()));
      if (partialPhysical) return partialPhysical.Name;
    }

    const defaultPhysical = physical.find(p => p.Default);
    if (defaultPhysical) return defaultPhysical.Name;
    if (physical[0]) return physical[0].Name;
  } catch (err) {
    console.warn('[WARN] Could not query Win32_Printer:', err.message);
  }
  return preferredName || '';
}

function sendRawToPrinter(printerName, buffer) {
  const tmpId = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const binPath = path.join(os.tmpdir(), `bestbill_test_${tmpId}.bin`);
  const psPath = path.join(os.tmpdir(), `bestbill_test_${tmpId}.ps1`);

  fs.writeFileSync(binPath, buffer);
  const psScript = `
param([string]$TargetDevice, [string]$BinFilePath)
$code = @'
using System;
using System.Runtime.InteropServices;
public class RawTestPrinter {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Ansi)]
    public class DOCINFOA {
        [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
        [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
        [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
    }
    [DllImport("winspool.Drv", EntryPoint="OpenPrinterA", SetLastError=true, CharSet=CharSet.Ansi, ExactSpelling=true)]
    public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);
    [DllImport("winspool.Drv", EntryPoint="ClosePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool ClosePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="StartDocPrinterA", SetLastError=true, CharSet=CharSet.Ansi, ExactSpelling=true)]
    public static extern uint StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);
    [DllImport("winspool.Drv", EntryPoint="EndDocPrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool EndDocPrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="StartPagePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool StartPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="EndPagePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool EndPagePrinter(IntPtr hPrinter);
    [DllImport("winspool.Drv", EntryPoint="WritePrinter", SetLastError=true, ExactSpelling=true)]
    public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);
    public static bool PrintRaw(string printerName, byte[] bytes) {
        IntPtr hPrinter;
        if (!OpenPrinter(printerName, out hPrinter, IntPtr.Zero)) return false;
        DOCINFOA di = new DOCINFOA();
        di.pDocName = "BestBill Font Size Test";
        di.pDataType = "RAW";
        uint docId = StartDocPrinter(hPrinter, 1, di);
        if (docId == 0) { ClosePrinter(hPrinter); return false; }
        if (!StartPagePrinter(hPrinter)) { EndDocPrinter(hPrinter); ClosePrinter(hPrinter); return false; }
        IntPtr pUnmanagedBytes = Marshal.AllocCoTaskMem(bytes.Length);
        Marshal.Copy(bytes, 0, pUnmanagedBytes, bytes.Length);
        int dwWritten;
        bool success = WritePrinter(hPrinter, pUnmanagedBytes, bytes.Length, out dwWritten);
        Marshal.FreeCoTaskMem(pUnmanagedBytes);
        EndPagePrinter(hPrinter);
        EndDocPrinter(hPrinter);
        ClosePrinter(hPrinter);
        return success;
    }
}
'@
try { Add-Type -TypeDefinition $code -ErrorAction Stop } catch {}
$bytes = [System.IO.File]::ReadAllBytes($BinFilePath)
$ok = [RawTestPrinter]::PrintRaw($TargetDevice, $bytes)
if (-not $ok) { exit 1 }
`;

  fs.writeFileSync(psPath, psScript, 'utf8');
  try {
    execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${psPath}" -TargetDevice "${printerName.replace(/"/g, '""')}" -BinFilePath "${binPath.replace(/"/g, '""')}"`, {
      stdio: 'inherit'
    });
  } finally {
    try { fs.unlinkSync(binPath); } catch (_) {}
    try { fs.unlinkSync(psPath); } catch (_) {}
  }
}

(async () => {
  const cfg = configManager.getConfig();
  const billingCfg = cfg.printers?.billing || {};
  const paperSize = billingCfg.paperSize || '80mm';
  const charLimit = billingCfg.charLimit || (paperSize === '58mm' ? 31 : 42);
  const printerName = resolveWindowsPrinter(argPrinter || billingCfg.printerName);

  if (!printerName) {
    console.error('No physical printer found. Pass printer name as 2nd argument: node test_print_sizes.js both "Printer Name"');
    process.exit(1);
  }

  console.log(`Using Printer: "${printerName}" | Paper: ${paperSize} | CharLimit: ${charLimit} | Mode: ${mode}`);

  const sampleItems = [
    { name: 'Veg Clear Soup', price: 150, qty: 1, notes: 'Less Spicy' },
    { name: 'Paneer Butter Masala', price: 280, qty: 2 },
    { name: 'Butter Naan', price: 45, qty: 4 },
    { name: 'Jeera Rice', price: 160, qty: 1 }
  ];
  const subtotal = sampleItems.reduce((s, i) => s + i.price * i.qty, 0);
  const finalAmount = subtotal;

  const buildBillPayload = (fontSizeLabel) => ({
    hotelName: `KANTARA HOTEL (${fontSizeLabel.toUpperCase()})`,
    hotelLocation: 'Main Road, Pune, Maharashtra',
    hotelPhone: '9822401802',
    billId: fontSizeLabel === 'large' ? 102 : 101,
    billNumber: fontSizeLabel === 'large' ? 102 : 101,
    table: 'Table 4 (Main Hall)',
    items: sampleItems,
    subtotal,
    gst: 0,
    cgst: 0,
    sgst: 0,
    gst_percentage: 0,
    cgst_percentage: 0,
    sgst_percentage: 0,
    roundOff: 0,
    finalAmount,
    discountPercentage: 0,
    notes: `Font Size: ${fontSizeLabel.toUpperCase()}`,
    printerSize: paperSize,
    charLimit,
    printFontSize: fontSizeLabel
  });

  const buildKotPayload = (fontSizeLabel) => ({
    table: `4 (${fontSizeLabel.toUpperCase()})`,
    floor: 'Main Hall',
    waiter: 'Owner',
    items: sampleItems.map(i => ({ name: i.name, qty: i.qty, notes: i.notes || '' })),
    notes: `KOT Font Size: ${fontSizeLabel.toUpperCase()}`,
    printerSize: paperSize,
    charLimit,
    printFontSize: fontSizeLabel
  });

  if (mode === 'medium' || mode === 'both') {
    console.log('Sending MEDIUM Bill...');
    sendRawToPrinter(printerName, printFormatter.formatBill(buildBillPayload('medium')));
    console.log('Sending MEDIUM KOT...');
    sendRawToPrinter(printerName, printFormatter.formatKOT(buildKotPayload('medium')));
  }

  if (mode === 'large' || mode === 'both') {
    console.log('Sending LARGE (25% larger) Bill...');
    sendRawToPrinter(printerName, printFormatter.formatBill(buildBillPayload('large')));
    console.log('Sending LARGE (25% larger) KOT...');
    sendRawToPrinter(printerName, printFormatter.formatKOT(buildKotPayload('large')));
  }

  if (mode === 'kot') {
    console.log('Sending MEDIUM & LARGE KOT...');
    sendRawToPrinter(printerName, printFormatter.formatKOT(buildKotPayload('medium')));
    sendRawToPrinter(printerName, printFormatter.formatKOT(buildKotPayload('large')));
  }

  console.log('Done! All test prints dispatched.');
  process.exit(0);
})();
