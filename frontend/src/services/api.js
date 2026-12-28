import axios from 'axios';
import { requestDeletePassword } from '../utils/deleteAuth';

const SERVER_URL_KEY = 'bestbill_server_url';

export function normalizeServerUrl(rawInput) {
  let value = String(rawInput || '').trim();
  if (!value) return '';
  // Remove accidental hash fragments like /#/ or /#/login
  value = value.split('#')[0].trim();
  // Remove trailing /api or trailing slashes
  value = value.replace(/\/+$/, '').replace(/\/api$/i, '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(value)) {
    value = `http://${value}`;
  }
  try {
    const parsed = new URL(value);
    if (!parsed.port && parsed.protocol === 'http:') {
      parsed.port = '5000';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function resolveInitialServerOrigin() {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem(SERVER_URL_KEY);
    if (saved) {
      const normalized = normalizeServerUrl(saved);
      if (normalized) return normalized;
    }
    if (window.location.protocol.startsWith('http')) {
      const host = window.location.hostname;
      if (host && host !== 'localhost' && host !== '127.0.0.1') {
        return `${window.location.protocol}//${window.location.host}`;
      }
    }
  }
  const envUrl = import.meta.env.VITE_API_URL;
  if (envUrl && /^https?:\/\//i.test(envUrl)) {
    return normalizeServerUrl(envUrl);
  }
  return 'http://localhost:5000';
}

export function getServerOrigin() {
  return resolveInitialServerOrigin();
}

export function getApiBaseURL() {
  return `${getServerOrigin()}/api`;
}

export function setServerOrigin(rawInput) {
  const origin = normalizeServerUrl(rawInput);
  if (!origin) return '';
  if (typeof window !== 'undefined') {
    localStorage.setItem(SERVER_URL_KEY, origin);
  }
  api.defaults.baseURL = `${origin}/api`;
  return origin;
}

const api = axios.create({
  baseURL: getApiBaseURL(),
  timeout: 12000,
});

// Add token and fresh baseURL to each request
api.interceptors.request.use((config) => {
  config.baseURL = config.baseURL || getApiBaseURL();
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle transient GET retries, 401/403 auth/license errors, and delete password prompts
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    // Retry idempotent GET requests once on transient LAN timeout/network drop
    if (
      originalRequest &&
      String(originalRequest.method || 'get').toLowerCase() === 'get' &&
      !originalRequest._lanRetried &&
      !originalRequest.skipRetry &&
      (!error.response || error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK')
    ) {
      originalRequest._lanRetried = true;
      await new Promise((resolve) => setTimeout(resolve, 600));
      return api.request(originalRequest);
    }

    if (
      error.response?.status === 400 &&
      error.response?.data?.requiresDeletePassword &&
      originalRequest &&
      !originalRequest._deleteRetried
    ) {
      const verifiedPassword = await requestDeletePassword();
      if (!verifiedPassword) {
        const cancelErr = new Error('Delete cancelled');
        cancelErr.isDeleteCancelled = true;
        return Promise.reject(cancelErr);
      }
      originalRequest._deleteRetried = true;
      originalRequest.headers = originalRequest.headers || {};
      originalRequest.headers['x-delete-password'] = verifiedPassword;
      return api.request(originalRequest);
    }

    const status = error.response?.status;
    const data = error.response?.data;
    const reqUrl = String(originalRequest?.url || '');
    const isNonSessionEndpoint = reqUrl.includes('/cloud-sync/') || reqUrl.includes('/guest/');
    const isRevokedOrExpired =
      (status === 401 && !isNonSessionEndpoint) ||
      (status === 403 &&
        (data?.message === 'SERVICE_BLOCKED' ||
          data?.message === 'PLAN_EXPIRED' ||
          data?.message === 'OFFLINE_SUSPENDED'));

    if (isRevokedOrExpired) {
      const hadToken = Boolean(localStorage.getItem('token') || localStorage.getItem('user'));
      const type = data?.message || 'SERVICE_BLOCKED';
      const reason = data?.reason || 'Session expired or access revoked. Contact Support: 9822401802';
      localStorage.setItem('revoked_type', type);
      localStorage.setItem('revoked_reason', reason);
      localStorage.removeItem('token');
      localStorage.removeItem('user');

      if (hadToken) {
        window.dispatchEvent(new CustomEvent('bestbill-auth-revoked'));
      }
      if (window.location.hash !== '#/login') {
        window.location.hash = '#/login';
      }
    }
    return Promise.reject(error);
  }
);

export default api;
