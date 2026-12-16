/**
 * Shared 2:00 AM business-day boundary helpers for frontend filtering & reporting.
 * A business day runs from 02:00:00 local time to 01:59:59 of the next calendar day.
 */
export const BUSINESS_DAY_RESET_HOUR = 2;
const RESET_SHIFT_MS = BUSINESS_DAY_RESET_HOUR * 60 * 60 * 1000;

export const formatDateOnly = (d) => {
  const dateObj = d instanceof Date ? d : new Date(d);
  if (isNaN(dateObj.getTime())) return '';
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseAppDate = (dateInput) => {
  if (!dateInput) return null;
  if (dateInput instanceof Date) {
    return isNaN(dateInput.getTime()) ? null : dateInput;
  }
  const raw = String(dateInput).trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [y, m, d] = raw.split('-').map(Number);
    return new Date(y, m - 1, d, BUSINESS_DAY_RESET_HOUR, 0, 0, 0);
  }

  // SQLite CURRENT_TIMESTAMP (datetime('now', 'localtime')) has no TZ suffix
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
    ? raw.replace(' ', 'T')
    : raw;

  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
};

/**
 * Returns the YYYY-MM-DD business date for a timestamp (shifting back by 2 hours).
 * Plain YYYY-MM-DD strings are returned unchanged.
 */
export const getBusinessDateString = (dateInput = new Date()) => {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const d = parseAppDate(dateInput);
  if (!d) return '';
  const shifted = new Date(d.getTime() - RESET_SHIFT_MS);
  return formatDateOnly(shifted);
};

export const getCurrentBusinessDateString = (now = new Date()) => getBusinessDateString(now);

/**
 * Returns a Date at local midnight corresponding to the record's business date.
 */
export const getBusinessDateObj = (dateInput = new Date()) => {
  const ymd = getBusinessDateString(dateInput);
  if (!ymd) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
};

export const addBusinessDays = (dateInput, deltaDays) => {
  const ymd = getBusinessDateString(dateInput);
  if (!ymd) return '';
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return formatDateOnly(dt);
};

export const getCurrentBusinessWeekRange = (now = new Date()) => {
  const bizToday = getBusinessDateObj(now) || new Date();
  const dayOfWeek = bizToday.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(bizToday.getFullYear(), bizToday.getMonth(), bizToday.getDate() + diffToMonday);
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
  return {
    start: formatDateOnly(monday),
    end: formatDateOnly(sunday)
  };
};
