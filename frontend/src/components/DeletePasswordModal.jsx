import { useState, useEffect, useRef } from 'react';
import { Lock, Eye, EyeOff } from 'lucide-react';
import api from '../services/api';
import { toast } from 'react-hot-toast';
import { registerDeletePromptHandler } from '../utils/deleteAuth';

const DeletePasswordModal = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [verifying, setVerifying] = useState(false);

  // Forgot Password state inside modal
  const [forgotMode, setForgotMode] = useState(false);
  const [masterCode, setMasterCode] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [resetting, setResetting] = useState(false);

  const resolverRef = useRef(null);

  useEffect(() => {
    const unregister = registerDeletePromptHandler(() => {
      return new Promise((resolve) => {
        resolverRef.current = resolve;
        setPassword('');
        setShowPwd(false);
        setErrorMsg('');
        setForgotMode(false);
        setMasterCode('');
        setNewPwd('');
        setConfirmPwd('');
        setIsOpen(true);
      });
    });
    return unregister;
  }, []);

  if (!isOpen) return null;

  const closeWithResult = (val) => {
    setIsOpen(false);
    setPassword('');
    setErrorMsg('');
    setForgotMode(false);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    if (resolve) resolve(val);
  };

  const handleVerifySubmit = async (e) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMsg('Please enter password');
      return;
    }

    setVerifying(true);
    setErrorMsg('');
    try {
      const res = await api.post('/hotel/internal-passwords/verify', {
        target: 'delete',
        password
      });
      if (res.data?.valid) {
        closeWithResult(password);
      } else {
        setErrorMsg('Wrong Password');
        toast.error('Wrong Password');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Wrong Password';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setVerifying(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!masterCode.trim()) {
      setErrorMsg('Please enter master password');
      return;
    }
    if (!newPwd.trim()) {
      setErrorMsg('Please enter new password');
      return;
    }
    if (newPwd !== confirmPwd) {
      setErrorMsg('Passwords do not match');
      return;
    }

    setResetting(true);
    try {
      await api.post('/hotel/internal-passwords/save', {
        masterPasscode: masterCode.trim(),
        target: 'delete',
        newPassword: newPwd.trim(),
        isReset: true
      });
      toast.success('Delete password reset successfully!');
      const updatedPwd = newPwd.trim();
      setForgotMode(false);
      setMasterCode('');
      setNewPwd('');
      setConfirmPwd('');
      setPassword(updatedPwd);
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to reset password';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setResetting(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(2, 6, 23, 0.85)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '20px'
      }}
      onClick={() => closeWithResult(null)}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          backgroundColor: 'var(--bg-card)',
          borderRadius: '24px',
          border: '1px solid var(--bg-border)',
          padding: '28px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <div style={{ width: '44px', height: '44px', borderRadius: '14px', backgroundColor: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Lock size={22} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 900, color: 'var(--text-primary)' }}>
              {forgotMode ? 'Reset Delete Password' : 'Delete Password Required'}
            </h3>
          </div>
        </div>

        <p style={{ margin: '0 0 18px 0', fontSize: '13px', color: 'var(--text-muted)', lineHeight: 1.5, fontWeight: 600 }}>
          {forgotMode
            ? 'Enter the initial master password to set a new Delete password.'
            : 'Enter your configured Delete password to permanently delete this record.'}
        </p>

        {!forgotMode ? (
          <form onSubmit={handleVerifySubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ position: 'relative' }}>
              <input
                type={showPwd ? 'text' : 'password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="Enter Delete Password"
                autoFocus
                style={{
                  width: '100%',
                  padding: '13px 40px 13px 14px',
                  borderRadius: '12px',
                  border: errorMsg ? '1.5px solid #ef4444' : '1px solid var(--bg-border)',
                  backgroundColor: 'var(--bg-base)',
                  color: 'var(--text-primary)',
                  fontSize: '15px',
                  fontWeight: 700,
                  outline: 'none'
                }}
              />
              <button
                type="button"
                onClick={() => setShowPwd((p) => !p)}
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            {errorMsg && (
              <div style={{ color: '#ef4444', fontSize: '13px', fontWeight: 700 }}>
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  setErrorMsg('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#0ea5e9',
                  fontSize: '12px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textDecoration: 'underline'
                }}
              >
                Forgot Password?
              </button>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => closeWithResult(null)}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid var(--bg-border)',
                  backgroundColor: 'var(--bg-base)',
                  color: 'var(--text-primary)',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={verifying}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '12px',
                  border: 'none',
                  backgroundColor: '#ef4444',
                  color: '#ffffff',
                  fontWeight: 900,
                  cursor: verifying ? 'not-allowed' : 'pointer',
                  opacity: verifying ? 0.7 : 1
                }}
              >
                {verifying ? 'Verifying...' : 'Verify & Delete'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleForgotSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="password"
              value={masterCode}
              onChange={(e) => {
                setMasterCode(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Enter Master Access Password"
              autoFocus
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '10px',
                border: '1px solid var(--bg-border)',
                backgroundColor: 'var(--bg-base)',
                color: 'var(--text-primary)',
                fontSize: '14px',
                fontWeight: 700,
                outline: 'none'
              }}
            />
            <input
              type="password"
              value={newPwd}
              onChange={(e) => {
                setNewPwd(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Enter New Delete Password"
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '10px',
                border: '1px solid var(--bg-border)',
                backgroundColor: 'var(--bg-base)',
                color: 'var(--text-primary)',
                fontSize: '14px',
                fontWeight: 700,
                outline: 'none'
              }}
            />
            <input
              type="password"
              value={confirmPwd}
              onChange={(e) => {
                setConfirmPwd(e.target.value);
                if (errorMsg) setErrorMsg('');
              }}
              placeholder="Confirm New Delete Password"
              style={{
                width: '100%',
                padding: '12px 14px',
                borderRadius: '10px',
                border: '1px solid var(--bg-border)',
                backgroundColor: 'var(--bg-base)',
                color: 'var(--text-primary)',
                fontSize: '14px',
                fontWeight: 700,
                outline: 'none'
              }}
            />

            {errorMsg && (
              <div style={{ color: '#ef4444', fontSize: '13px', fontWeight: 700 }}>
                {errorMsg}
              </div>
            )}

            <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setErrorMsg('');
                }}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '12px',
                  border: '1px solid var(--bg-border)',
                  backgroundColor: 'var(--bg-base)',
                  color: 'var(--text-primary)',
                  fontWeight: 800,
                  cursor: 'pointer'
                }}
              >
                Back
              </button>
              <button
                type="submit"
                disabled={resetting}
                style={{
                  flex: 1,
                  padding: '12px',
                  borderRadius: '12px',
                  border: 'none',
                  backgroundColor: '#0ea5e9',
                  color: '#ffffff',
                  fontWeight: 900,
                  cursor: resetting ? 'not-allowed' : 'pointer',
                  opacity: resetting ? 0.7 : 1
                }}
              >
                {resetting ? 'Saving...' : 'Reset Password'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default DeletePasswordModal;
