/**
 * Resolve effective Menu/Item language independently from App UI language.
 * Falls back to App language when no explicit menu preference is set.
 */
export const getMenuLanguage = (user, contextMenuLang) => {
  if (user?.menu_language) return user.menu_language;
  if (contextMenuLang) return contextMenuLang;
  if (typeof window !== 'undefined') {
    const storedMenu = localStorage.getItem('menu_language');
    if (storedMenu) return storedMenu;
    if (user?.app_language === 'mr') return 'mr';
    const storedApp = localStorage.getItem('app_language');
    if (storedApp === 'mr') return 'mr';
  }
  return user?.app_language === 'mr' ? 'mr' : 'en';
};

/**
 * Resolve localized menu item display name using menu language.
 */
export const getLocalizedItemName = (item, menuLang, fallbackItems = []) => {
  if (!item) return '';
  if (menuLang !== 'mr') return item.name || '';
  if (item.marathi_name) return item.marathi_name;
  const match = fallbackItems.find(
    (a) => (item.menu_item_id && a.id === item.menu_item_id) || a.id === item.id || a.name === item.name
  );
  return match?.marathi_name || item.name || '';
};
