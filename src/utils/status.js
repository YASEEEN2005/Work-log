import { SLOTS, isSunday, slotWindow } from './time.js';

export function hasSlotsForDate(date, startDate) {
  if (isSunday(date)) return false;
  if (startDate && date < startDate) return false;
  return true;
}

export function getEffectiveHour(slot, request) {
  if (
    request &&
    request.type === 'SWITCH' &&
    request.status === 'APPROVED' &&
    Number.isInteger(request.targetHour)
  ) {
    return request.targetHour;
  }
  return SLOTS[slot];
}

export function entryStatus(date, slot, entry, now = new Date(), request = null) {
  if (entry) return entry.late ? 'LATE' : 'ON_TIME';
  if (request && request.type === 'LEAVE' && request.status === 'APPROVED') {
    return 'LEAVE';
  }
  const overrideHour =
    request &&
    request.type === 'SWITCH' &&
    request.status === 'APPROVED' &&
    Number.isInteger(request.targetHour)
      ? request.targetHour
      : null;
  return slotWindow(date, slot, now, overrideHour);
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

export function serializeRequest(reqDoc) {
  if (!reqDoc) return null;
  const userObj =
    reqDoc.user && typeof reqDoc.user === 'object' && reqDoc.user._id
      ? reqDoc.user
      : null;
  const reviewerObj =
    reqDoc.reviewedBy &&
    typeof reqDoc.reviewedBy === 'object' &&
    reqDoc.reviewedBy._id
      ? reqDoc.reviewedBy
      : null;

  return {
    id: String(reqDoc._id),
    user: userObj ? String(userObj._id) : String(reqDoc.user),
    userName: userObj ? userObj.name : undefined,
    date: reqDoc.date,
    slot: reqDoc.slot,
    type: reqDoc.type,
    targetHour: reqDoc.targetHour ?? null,
    reason: reqDoc.reason ?? '',
    status: reqDoc.status,
    reviewedBy: reviewerObj
      ? String(reviewerObj._id)
      : reqDoc.reviewedBy
        ? String(reqDoc.reviewedBy)
        : null,
    reviewedByName: reviewerObj ? reviewerObj.name : undefined,
    reviewedAt: reqDoc.reviewedAt
      ? new Date(reqDoc.reviewedAt).toISOString()
      : null,
    createdAt: reqDoc.createdAt ? new Date(reqDoc.createdAt).toISOString() : null,
  };
}

export function buildDaySlots(
  date,
  startDate,
  entriesBySlot,
  now = new Date(),
  requestsBySlot = new Map()
) {
  if (!hasSlotsForDate(date, startDate)) return [];
  return SLOTS.map((_, slot) => {
    const entry = entriesBySlot.get(slot) ?? null;
    const request = requestsBySlot.get(slot) ?? null;
    return {
      slot,
      effectiveHour: getEffectiveHour(slot, request),
      status: entryStatus(date, slot, entry, now, request),
      entry: serializeEntry(entry),
      request: serializeRequest(request),
    };
  });
}

export function countStatuses(slots) {
  const counts = {
    onTime: 0,
    late: 0,
    missed: 0,
    leave: 0,
    open: 0,
    upcoming: 0,
  };
  for (const s of slots) {
    if (s.status === 'ON_TIME') counts.onTime++;
    else if (s.status === 'LATE') counts.late++;
    else if (s.status === 'MISSED') counts.missed++;
    else if (s.status === 'LEAVE') counts.leave++;
    else if (s.status === 'OPEN') counts.open++;
    else if (s.status === 'UPCOMING') counts.upcoming++;
  }
  return {
    ...counts,
    percent: computePercent(counts.onTime, counts.late, counts.missed),
  };
}
