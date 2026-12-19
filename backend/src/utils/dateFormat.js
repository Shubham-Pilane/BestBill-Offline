function parseLocalDate(input) {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? null : input;
  }
  if (typeof input === 'string') {
    const trimmed = input.trim();
    const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (dateOnlyMatch) {
      const y = Number(dateOnlyMatch[1]);
      const m = Number(dateOnlyMatch[2]) - 1;
      const d = Number(dateOnlyMatch[3]);
      const parsed = new Date(y, m, d);
      return isNaN(parsed.getTime()) ? null : parsed;
    }
  }
  const parsed = new Date(input);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function formatDateDDMMYYYY(input, fallback = 'N/A') {
  const date = parseLocalDate(input);
  if (!date) return fallback;
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
}

function formatDateTimeDDMMYYYY(
  input,
  { includeSeconds = false, includeComma = true, fallback = 'N/A' } = {}
) {
  const date = parseLocalDate(input);
  if (!date) return fallback;
  const datePart = formatDateDDMMYYYY(date, fallback);
  const hours24 = date.getHours();
  const ampm = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  const hh = String(hours12).padStart(2, '0');
  const min = String(date.getMinutes()).padStart(2, '0');
  const sec = String(date.getSeconds()).padStart(2, '0');
  const timePart = includeSeconds ? `${hh}:${min}:${sec} ${ampm}` : `${hh}:${min} ${ampm}`;
  return includeComma ? `${datePart}, ${timePart}` : `${datePart} ${timePart}`;
}

module.exports = {
  formatDateDDMMYYYY,
  formatDateTimeDDMMYYYY
};
