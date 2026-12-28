import { createContext, useState, useContext, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const savedUser = localStorage.getItem('user');
    if (savedUser) {
      let parsed = null;
      try {
        parsed = JSON.parse(savedUser);
      } catch (parseErr) {
        console.warn('[AUTH] Clearing corrupted localStorage user:', parseErr?.message);
        localStorage.removeItem('user');
        localStorage.removeItem('token');
      }
      if (parsed && typeof parsed === 'object') {
        setUser(parsed);
        // Fetch latest profile & hotel details from backend DB to overwrite stale localStorage cache
        api.get('/profile').then(res => {
          if (res.data && res.data.user) {
            const prof = res.data.user;
            const syncedAppLang = prof.app_language === 'mr' ? 'mr' : 'en';
            const syncedMenuLang = prof.menu_language || syncedAppLang;
            localStorage.setItem('app_language', syncedAppLang);
            localStorage.setItem('menu_language', syncedMenuLang);
            api.get('/auth/subscription-status').then(subRes => {
              const freshUser = {
                ...parsed,
                name: prof.name || parsed.name,
                email: prof.email || parsed.email,
                can_settle_bill: prof.role === 'owner' ? true : Boolean(prof.can_settle_bill),
                cancelOrdersEnabled: prof.cancelOrdersEnabled ?? parsed.cancelOrdersEnabled,
                whatsAppBillingEnabled: prof.whatsAppBillingEnabled ?? parsed.whatsAppBillingEnabled,
                app_language: prof.app_language || parsed.app_language || 'en',
                menu_language: prof.menu_language || syncedMenuLang,
                has_custom_menu_language: prof.has_custom_menu_language ?? parsed.has_custom_menu_language ?? false,
                print_lang_kot: prof.print_lang_kot || parsed.print_lang_kot || 'en',
                print_lang_bill: prof.print_lang_bill || parsed.print_lang_bill || 'en',
                hotel_name: prof.hotel_name || parsed.hotel_name,
                hotel_location: prof.hotel_location || parsed.hotel_location,
                hotel_phone: prof.hotel_phone || parsed.hotel_phone,
                upi_id: prof.upi_id || parsed.upi_id,
                gst_percentage: prof.gst_percentage ?? parsed.gst_percentage,
                cgst_percentage: prof.cgst_percentage ?? parsed.cgst_percentage ?? 0,
                sgst_percentage: prof.sgst_percentage ?? parsed.sgst_percentage ?? 0,
                fssai_number: prof.fssai_number || parsed.fssai_number,
                tableCardSize: prof.tableCardSize || prof.table_card_size || parsed.tableCardSize || parsed.table_card_size || localStorage.getItem('cfg_table_card_size') || 'big',
                licenseWarning: subRes?.data?.warning,
                offlineDays: subRes?.data?.offlineDays
              };
              localStorage.setItem('user', JSON.stringify(freshUser));
              setUser(freshUser);
            }).catch(() => {
              const freshUser = {
                ...parsed,
                name: prof.name || parsed.name,
                email: prof.email || parsed.email,
                can_settle_bill: prof.role === 'owner' ? true : Boolean(prof.can_settle_bill),
                cancelOrdersEnabled: prof.cancelOrdersEnabled ?? parsed.cancelOrdersEnabled,
                whatsAppBillingEnabled: prof.whatsAppBillingEnabled ?? parsed.whatsAppBillingEnabled,
                app_language: prof.app_language || parsed.app_language || 'en',
                menu_language: prof.menu_language || syncedMenuLang,
                has_custom_menu_language: prof.has_custom_menu_language ?? parsed.has_custom_menu_language ?? false,
                print_lang_kot: prof.print_lang_kot || parsed.print_lang_kot || 'en',
                print_lang_bill: prof.print_lang_bill || parsed.print_lang_bill || 'en',
                hotel_name: prof.hotel_name || parsed.hotel_name,
                hotel_location: prof.hotel_location || parsed.hotel_location,
                hotel_phone: prof.hotel_phone || parsed.hotel_phone,
                upi_id: prof.upi_id || parsed.upi_id,
                gst_percentage: prof.gst_percentage ?? parsed.gst_percentage,
                cgst_percentage: prof.cgst_percentage ?? parsed.cgst_percentage ?? 0,
                sgst_percentage: prof.sgst_percentage ?? parsed.sgst_percentage ?? 0,
                fssai_number: prof.fssai_number || parsed.fssai_number,
                tableCardSize: prof.tableCardSize || prof.table_card_size || parsed.tableCardSize || parsed.table_card_size || localStorage.getItem('cfg_table_card_size') || 'big',
              };
              localStorage.setItem('user', JSON.stringify(freshUser));
              setUser(freshUser);
            });
          }
        }).catch(() => {});
      }
    }
    setLoading(false);

    const handleForceLogout = () => {
      setUser(null);
    };
    window.addEventListener('bestbill-auth-revoked', handleForceLogout);
    return () => {
      window.removeEventListener('bestbill-auth-revoked', handleForceLogout);
    };
  }, []);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('token', res.data.token);
    localStorage.setItem('user', JSON.stringify(res.data.user));
    const appLang = res.data.user?.app_language === 'mr' ? 'mr' : 'en';
    const menuLang = res.data.user?.menu_language || appLang;
    localStorage.setItem('app_language', appLang);
    localStorage.setItem('menu_language', menuLang);
    setUser(res.data.user);
    return res.data;
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setUser(null);
  };

  const updateUser = (newData) => {
    const updated = { ...user, ...newData };
    localStorage.setItem('user', JSON.stringify(updated));
    setUser(updated);
  };

  return (
    <AuthContext.Provider value={{ user, login, logout, updateUser, loading }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
