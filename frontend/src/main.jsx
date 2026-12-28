import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { BluetoothPrinterService } from './services/bluetoothPrinterService'

// Proactively clear any legacy Workbox service workers & stale precaches over HTTP(S)
if (typeof window !== 'undefined' && window.location.protocol.startsWith('http')) {
  (async () => {
    try {
      let hadController = Boolean(navigator.serviceWorker?.controller);
      let unregisteredAny = false;
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        if (registrations.length > 0) {
          await Promise.all(registrations.map((reg) => reg.unregister()));
          unregisteredAny = true;
        }
      }
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        if (cacheNames.length > 0) {
          await Promise.all(cacheNames.map((name) => caches.delete(name)));
        }
      }
      if (hadController && unregisteredAny && !sessionStorage.getItem('bestbill_sw_reloaded')) {
        sessionStorage.setItem('bestbill_sw_reloaded', '1');
        window.location.reload();
      }
    } catch (_) {
      // Ignore browser storage/SW restrictions
    }
  })();
}

BluetoothPrinterService.bootstrap();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

