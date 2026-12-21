import { SLOTS, isSunday, slotWindow } from './time.js';

export function hasSlotsForDate(date, startDate) {
  if (isSunday(date)) return false;
  if (startDate && date < startDate) return false;
  return true;
}

export function entryStatus(date, slot, entry, now = new Date()) {
  if (entry) return entry.late ? 'LATE' : 'ON_TIME';
  return slotWindow(date, slot, now);
}

export function computePercent(onTime, late, missed) {
  const denom = onTime + late + missed;
  if (denom === 0) return null;
  return Math.round(((onTime + late) / denom) * 100);
}

export function serializeEntry(entry) {
  if (!entry) return null;
  return {
    id: String(entry._id),
    user: String(entry.user),
    date: entry.date,
    slot: entry.slot,
    text: entry.text,
    images: (entry.images ?? []).map((img) => ({
      key: img.key,
      url: img.url,
    })),
    late: Boolean(entry.late),
    editedAt: entry.editedAt ? new Date(entry.editedAt).toISOString() : null,
    createdAt: entry.createdAt ? new Date(entry.createdAt).toISOString() : null,
    updatedAt: entry.updatedAt ? new Date(entry.updatedAt).toISOString() : null,
  };
}

export function buildDaySlots(date, startDate, entriesBySlot, now = new Date()) {
  if (!hasSlotsForDate(date, startDate)) return [];
  return SLOTS.map((_, slot) => {
    const entry = entriesBySlot.get(slot) ?? null;
    return {
      slot,
      status: entryStatus(date, slot, entry, now),
      entry: serializeEntry(entry),
    };
  });
}

export function countStatuses(slots) {
  const counts = {
    onTime: 0,
    late: 0,
    missed: 0,
    open: 0,
    upcoming: 0,
  };
  for (const s of slots) {
    if (s.status === 'ON_TIME') counts.onTime++;
    else if (s.status === 'LATE') counts.late++;
    else if (s.status === 'MISSED') counts.missed++;
    else if (s.status === 'OPEN') counts.open++;
    else if (s.status === 'UPCOMING') counts.upcoming++;
  }
  return {
    ...counts,
    percent: computePercent(counts.onTime, counts.late, counts.missed),
  };
}
