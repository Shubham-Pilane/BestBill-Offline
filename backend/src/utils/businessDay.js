/**
 * Shared 2:00 AM business-day boundary helpers.
 * A business day runs from 02:00:00 local time to 01:59:59 of the next calendar day.
 */
const BUSINESS_DAY_RESET_HOUR = 2;
const RESET_SHIFT_MS = BUSINESS_DAY_RESET_HOUR * 60 * 60 * 1000;

function formatYmd(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseAppDate(dateInput) {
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

  // SQLite CURRENT_TIMESTAMP (datetime('now', 'localtime')) is stored without TZ as "YYYY-MM-DD HH:MM:SS"
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(raw)
    ? raw.replace(' ', 'T')
    : raw;

  const parsed = new Date(normalized);
  return isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Returns the YYYY-MM-DD business date for a timestamp, using 2:00 AM as day start.
 * Plain YYYY-MM-DD strings are treated as already representing a business date.
 */
function getBusinessDateString(dateInput = new Date()) {
  if (typeof dateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim())) {
    return dateInput.trim();
  }
  const d = parseAppDate(dateInput);
  if (!d) return '';
  const shifted = new Date(d.getTime() - RESET_SHIFT_MS);
  return formatYmd(shifted);
}

function getCurrentBusinessDate(now = new Date()) {
  return getBusinessDateString(now);
}

function addBusinessDays(dateStr, deltaDays) {
  const clean = getBusinessDateString(dateStr);
  if (!clean) return '';
  const [y, m, d] = clean.split('-').map(Number);
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return formatYmd(dt);
}

/**
 * SQLite expression converting a timestamp/date column into its YYYY-MM-DD business date (2:00 AM cutoff).
 * Handles date-only strings (YYYY-MM-DD), UTC ISO strings (...Z), and localtime SQLite strings.
 */
function businessDateSql(col) {
  return `(CASE WHEN length(trim(${col})) <= 10 THEN date(${col}) WHEN ${col} LIKE '%Z' OR ${col} LIKE '%+%' THEN date(${col}, 'localtime', '-2 hours') ELSE date(${col}, '-2 hours') END)`;
}

function currentBusinessDateSql(offsetDays = 0) {
  if (!offsetDays) {
    return `date('now', 'localtime', '-2 hours')`;
  }
  const sign = offsetDays > 0 ? `+${offsetDays}` : `${offsetDays}`;
  return `date('now', 'localtime', '-2 hours', '${sign} days')`;
}

function businessMonthSql(col) {
  return `strftime('%Y-%m', ${businessDateSql(col)})`;
}

function currentBusinessMonthSql(offsetMonths = 0) {
  if (!offsetMonths) {
    return `strftime('%Y-%m', date('now', 'localtime', '-2 hours'))`;
  }
  const sign = offsetMonths > 0 ? `+${offsetMonths}` : `${offsetMonths}`;
  return `strftime('%Y-%m', date('now', 'localtime', '-2 hours', 'start of month', '${sign} month'))`;
}

module.exports = {
  BUSINESS_DAY_RESET_HOUR,
  parseAppDate,
  getBusinessDateString,
  getCurrentBusinessDate,
  addBusinessDays,
  businessDateSql,
  currentBusinessDateSql,
  businessMonthSql,
  currentBusinessMonthSql
};
