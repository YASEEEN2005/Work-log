export const SLOTS = [11, 12, 13, 14, 15];

const IST_OFFSET_MS = 330 * 60000;

export function istNow(now = new Date()) {
  const d = new Date(now.getTime() + IST_OFFSET_MS);
  return {
    date: d.toISOString().slice(0, 10),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
}

export const isSunday = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0;

export function isValidDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }
  const d = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === date;
}

export function isValidMonth(month) {
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month);
}

export function isValidTime(time) {
  return typeof time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function daysInMonth(month) {
  const [year, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const days = [];
  for (let day = 1; day <= count; day++) {
    days.push(`${month}-${String(day).padStart(2, '0')}`);
  }
  return days;
}

// State of an EMPTY slot (supports optional rescheduled startHourOverride)
export function slotWindow(date, slot, now = new Date(), startHourOverride = null) {
  const t = istNow(now);
  if (date > t.date) return 'UPCOMING';
  if (date < t.date) return 'MISSED';
  const baseHour = startHourOverride ?? SLOTS[slot];
  const start = baseHour * 60;
  const end = Math.min(start + 120, 1440);
  if (t.minutes < start) return 'UPCOMING';
  if (t.minutes < end) return 'OPEN';
  return 'MISSED';
}

export const isLate = (slot, now = new Date(), startHourOverride = null) => {
  const baseHour = startHourOverride ?? SLOTS[slot];
  return istNow(now).minutes >= (baseHour + 1) * 60;
};
