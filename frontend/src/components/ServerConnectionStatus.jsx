import { useState, useEffect, useCallback, useRef } from 'react';
import { RefreshCw, Wifi, WifiOff, AlertTriangle, Monitor, QrCode, RotateCcw, X } from 'lucide-react';
import api, { getServerOrigin } from '../services/api';

const FAILURE_THRESHOLD = 3;

const ServerConnectionStatus = ({ compact = false, showDetailsAlways = false }) => {
  const [status, setStatus] = useState('checking'); // 'checking' | 'connected' | 'reconnecting' | 'disconnected'
  const [isChecking, setIsChecking] = useState(false);
  const [lastChecked, setLastChecked] = useState(null);
  const [showModal, setShowModal] = useState(false);

  const failCountRef = useRef(0);
  const inFlightRef = useRef(false);
  const retryTimerRef = useRef(null);

  const checkServerHealth = useCallback(async ({ manual = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setIsChecking(true);

    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }

    try {
      const res = await api.get('/health', {
        timeout: 5000,
        skipRetry: true,
        params: { _t: Date.now() }
      });
      if (res.status === 200) {
        failCountRef.current = 0;
        setStatus('connected');
        setShowModal(false);
      } else {
        throw new Error(`Unexpected status ${res.status}`);
      }
    } catch (err) {
      failCountRef.current += 1;
      console.warn(`Server health check failed (${failCountRef.current}/${FAILURE_THRESHOLD}):`, err?.message || err);

      if (manual || failCountRef.current >= FAILURE_THRESHOLD) {
        setStatus('disconnected');
      } else {
        setStatus('reconnecting');
        // Fast retry before declaring offline so brief Wi-Fi hiccups stay silent
        retryTimerRef.current = setTimeout(() => {
          checkServerHealth();
        }, 2000);
      }
    } finally {
      inFlightRef.current = false;
      setIsChecking(false);
      setLastChecked(
        new Date().toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true
        })
      );
    }
  }, []);

  useEffect(() => {
    checkServerHealth();

    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        checkServerHealth();
      }
    }, 10000);

    const handleOnline = () => {
      failCountRef.current = 0;
      checkServerHealth();
    };

    const handleOffline = () => {
      failCountRef.current = FAILURE_THRESHOLD;
      setStatus('disconnected');
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkServerHealth();
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(interval);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [checkServerHealth]);

  const serverOrigin = getServerOrigin();

  if (status === 'checking') {
    return (
      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 12px',
        borderRadius: '100px',
        backgroundColor: 'rgba(14, 165, 233, 0.1)',
        border: '1px solid rgba(14, 165, 233, 0.2)',
        color: '#0ea5e9',
        fontSize: '12px',
        fontWeight: 700
      }}>
        <RefreshCw size={13} style={{ animation: 'spin 1.5s linear infinite' }} />
        {compact ? 'Checking' : 'Checking...'}
      </div>
    );
  }

  if (status === 'reconnecting') {
    return (
      <div
        onClick={() => checkServerHealth({ manual: true })}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 12px',
          borderRadius: '100px',
          backgroundColor: 'rgba(245, 158, 11, 0.12)',
          border: '1px solid rgba(245, 158, 11, 0.35)',
          color: '#b45309',
          fontSize: '12px',
          fontWeight: 700,
          cursor: 'pointer'
        }}
      >
        <RefreshCw size={13} style={{ animation: 'spin 1.2s linear infinite' }} />
        <span>Reconnecting...</span>
      </div>
    );
  }

  if (status === 'connected' && !showDetailsAlways) {
    return (
      <div style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 12px',
        borderRadius: '100px',
        backgroundColor: 'rgba(34, 197, 94, 0.1)',
        border: '1px solid rgba(34, 197, 94, 0.3)',
        transition: 'all 0.2s ease'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ position: 'relative', display: 'flex', height: '8px', width: '8px' }}>
            <span style={{ position: 'relative', display: 'inline-flex', borderRadius: '50%', height: '8px', width: '8px', backgroundColor: '#16a34a' }}></span>
          </span>
          <Wifi size={14} style={{ color: '#16a34a' }} />
          <span style={{ color: '#15803d', fontSize: '12px', fontWeight: 700 }}>Connected</span>
        </div>
        <button
          type="button"
          onClick={() => checkServerHealth({ manual: true })}
          disabled={isChecking}
          title={`Connected to ${serverOrigin} (Last check: ${lastChecked || '-'})`}
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#16a34a', display: 'flex', alignItems: 'center' }}
        >
          <RefreshCw size={13} style={{ animation: isChecking ? 'spin 1s linear infinite' : 'none' }} />
        </button>
      </div>
    );
  }

  return (
    <>
      <div
        onClick={() => setShowModal(true)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px',
          borderRadius: '100px',
          backgroundColor: 'rgba(239, 68, 68, 0.12)',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          cursor: 'pointer'
        }}
      >
        <span style={{ display: 'inline-flex', borderRadius: '50%', height: '8px', width: '8px', backgroundColor: '#dc2626' }}></span>
        <WifiOff size={14} style={{ color: '#dc2626' }} />
        <span style={{ color: '#b91c1c', fontSize: '12px', fontWeight: 800 }}>Offline</span>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); checkServerHealth({ manual: true }); }}
          disabled={isChecking}
          title="Retry Connection"
          style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#dc2626', display: 'flex', alignItems: 'center' }}
        >
          <RefreshCw size={13} style={{ animation: isChecking ? 'spin 1s linear infinite' : 'none' }} />
        </button>
      </div>

      {showModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(4px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          fontFamily: "'Inter', sans-serif"
        }}>
          <div style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--bg-card, #0f172a)',
            borderRadius: '16px',
            border: '1px solid var(--bg-border, #334155)',
            padding: '22px',
            boxShadow: '0 20px 40px rgba(0, 0, 0, 0.35)',
            maxHeight: '90vh',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingBottom: '12px', borderBottom: '1px solid var(--bg-border, #334155)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <WifiOff size={20} style={{ color: '#dc2626' }} />
                <div>
                  <h3 style={{ color: 'var(--text-primary, #f8fafc)', fontSize: '16px', fontWeight: 700, margin: 0 }}>
                    Server Unreachable
                  </h3>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)' }}>
                    {serverOrigin} {lastChecked ? `• Last check ${lastChecked}` : ''}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted, #94a3b8)', cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '13px', color: 'var(--text-primary, #e2e8f0)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px', borderRadius: '8px', backgroundColor: 'var(--bg-base, #020617)', border: '1px solid var(--bg-border, #1e293b)' }}>
                <Monitor size={16} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>1. Check PC app is open</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)' }}>Ensure BestBill POS is running on the host PC and PC is not asleep.</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px', borderRadius: '8px', backgroundColor: 'var(--bg-base, #020617)', border: '1px solid var(--bg-border, #1e293b)' }}>
                <Wifi size={16} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>2. Same Wi-Fi & Private network</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)' }}>Disable Mobile Data auto-switch / Battery Saver, and confirm PC Wi-Fi is Private with Port 5000 allowed in Windows Firewall.</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px', borderRadius: '8px', backgroundColor: 'var(--bg-base, #020617)', border: '1px solid var(--bg-border, #1e293b)' }}>
                <QrCode size={16} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>3. Verify Host IP Address</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)' }}>Check the active IP in PC Profile Settings → Local Network & Staff Connection.</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '10px', borderRadius: '8px', backgroundColor: 'var(--bg-base, #020617)', border: '1px solid var(--bg-border, #1e293b)' }}>
                <RotateCcw size={16} style={{ color: 'var(--text-muted)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong>4. Check router AP isolation</strong>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted, #94a3b8)' }}>Turn off AP/Client Isolation in router settings and avoid Guest Wi-Fi.</div>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => checkServerHealth({ manual: true })}
              disabled={isChecking}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                backgroundColor: '#1d4ed8',
                color: '#ffffff',
                border: 'none',
                padding: '11px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 700,
                cursor: isChecking ? 'wait' : 'pointer'
              }}
            >
              <RefreshCw size={15} style={{ animation: isChecking ? 'spin 1s linear infinite' : 'none' }} />
              {isChecking ? 'Checking Connection...' : 'Retry Connection'}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default ServerConnectionStatus;
