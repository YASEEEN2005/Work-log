import test from 'node:test';
import assert from 'node:assert/strict';
import { istNow, isSunday, slotWindow, isLate } from '../src/utils/time.js';
import {
  entryStatus,
  computePercent,
  buildDaySlots,
} from '../src/utils/status.js';

// Helper: build UTC Date from IST YYYY-MM-DD HH:MM
function istDate(date, hh, mm) {
  const [y, mo, d] = date.split('-').map(Number);
  const utcMs = Date.UTC(y, mo - 1, d, hh, mm) - 330 * 60000;
  return new Date(utcMs);
}

test('slot 0 (11-12): 10:59 UPCOMING, 11:00 OPEN, 12:00 late, 12:59 OPEN, 13:00 MISSED', () => {
  const day = '2026-12-21'; // Monday

  const t1059 = istDate(day, 10, 59);
  assert.equal(slotWindow(day, 0, t1059), 'UPCOMING');
  assert.equal(isLate(0, t1059), false);

  const t1100 = istDate(day, 11, 0);
  assert.equal(slotWindow(day, 0, t1100), 'OPEN');
  assert.equal(isLate(0, t1100), false);

  const t1159 = istDate(day, 11, 59);
  assert.equal(slotWindow(day, 0, t1159), 'OPEN');
  assert.equal(isLate(0, t1159), false);

  const t1200 = istDate(day, 12, 0);
  assert.equal(slotWindow(day, 0, t1200), 'OPEN');
  assert.equal(isLate(0, t1200), true);

  const t1259 = istDate(day, 12, 59);
  assert.equal(slotWindow(day, 0, t1259), 'OPEN');
  assert.equal(isLate(0, t1259), true);

  const t1300 = istDate(day, 13, 0);
  assert.equal(slotWindow(day, 0, t1300), 'MISSED');
});

test('slot 4 (3-4): 16:59 OPEN (late), 17:00 MISSED', () => {
  const day = '2026-12-21';

  const t1559 = istDate(day, 15, 59);
  assert.equal(slotWindow(day, 4, t1559), 'OPEN');
  assert.equal(isLate(4, t1559), false);

  const t1600 = istDate(day, 16, 0);
  assert.equal(slotWindow(day, 4, t1600), 'OPEN');
  assert.equal(isLate(4, t1600), true);

  const t1659 = istDate(day, 16, 59);
  assert.equal(slotWindow(day, 4, t1659), 'OPEN');
  assert.equal(isLate(4, t1659), true);

  const t1700 = istDate(day, 17, 0);
  assert.equal(slotWindow(day, 4, t1700), 'MISSED');
});

test('IST date rolls over at 18:30 UTC', () => {
  const before = new Date('2026-12-21T18:29:59Z');
  assert.equal(istNow(before).date, '2026-12-21');
  assert.equal(istNow(before).minutes, 23 * 60 + 59);

  const atRollover = new Date('2026-12-21T18:30:00Z');
  assert.equal(istNow(atRollover).date, '2026-12-22');
  assert.equal(istNow(atRollover).minutes, 0);
});

test('past and future dates, Sunday, startDate, and percentage rules', () => {
  const now = istDate('2026-12-21', 12, 0); // Monday
  assert.equal(slotWindow('2026-12-19', 0, now), 'MISSED');
  assert.equal(slotWindow('2026-12-22', 0, now), 'UPCOMING');

  assert.equal(isSunday('2026-12-20'), true);
  assert.equal(isSunday('2026-12-21'), false);

  assert.deepEqual(buildDaySlots('2026-12-20', '2026-12-01', new Map(), now), []);
  assert.deepEqual(buildDaySlots('2026-12-19', '2026-12-21', new Map(), now), []);

  assert.equal(entryStatus('2026-12-21', 0, { late: false }, now), 'ON_TIME');
  assert.equal(entryStatus('2026-12-21', 0, { late: true }, now), 'LATE');

  assert.equal(computePercent(0, 0, 0), null);
  assert.equal(computePercent(2, 1, 1), 75);
  assert.equal(computePercent(1, 1, 1), 67);
});

test('approved LEAVE and SWITCH slot rules', () => {
  const day = '2026-12-26'; // Saturday

  // Approved leave overrides UPCOMING/OPEN/MISSED and is excluded from missed %
  const leaveReq = { type: 'LEAVE', status: 'APPROVED', targetHour: null };
  assert.equal(entryStatus(day, 1, null, istDate(day, 15, 0), leaveReq), 'LEAVE');

  // Pending leave does NOT turn slot into LEAVE yet
  const pendingReq = { type: 'LEAVE', status: 'PENDING', targetHour: null };
  assert.equal(entryStatus(day, 1, null, istDate(day, 12, 30), pendingReq), 'OPEN');

  // Switched slot (12-1 moved to 18-19) opens at 18:00, late at 19:00, missed at 20:00
  const switchReq = { type: 'SWITCH', status: 'APPROVED', targetHour: 18 };
  assert.equal(entryStatus(day, 1, null, istDate(day, 12, 30), switchReq), 'UPCOMING');
  assert.equal(entryStatus(day, 1, null, istDate(day, 17, 59), switchReq), 'UPCOMING');
  assert.equal(entryStatus(day, 1, null, istDate(day, 18, 0), switchReq), 'OPEN');
  assert.equal(isLate(1, istDate(day, 18, 59), 18), false);
  assert.equal(isLate(1, istDate(day, 19, 0), 18), true);
  assert.equal(entryStatus(day, 1, null, istDate(day, 19, 59), switchReq), 'OPEN');
  assert.equal(entryStatus(day, 1, null, istDate(day, 20, 0), switchReq), 'MISSED');

  // Switched to 23:00 caps cleanly at midnight (1440 min)
  const lateSwitch = { type: 'SWITCH', status: 'APPROVED', targetHour: 23 };
  assert.equal(entryStatus(day, 4, null, istDate(day, 23, 30), lateSwitch), 'OPEN');
});
