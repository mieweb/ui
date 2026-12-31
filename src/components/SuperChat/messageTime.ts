import { toDateTime } from '../../views/types';

/** Use local midnight for ISO calendar dates and preserve legacy timestamps. */
export function messageDate(time: Date | string): Date {
  if (time instanceof Date) return time;
  // Native parsing handles instants and legacy strings efficiently during
  // sorting, but treats an ISO date without a time as UTC midnight.
  if (!/^\d{4}(?:-\d{2}){0,2}$/.test(time)) {
    const date = new Date(time);
    if (Number.isFinite(date.getTime())) return date;
  }
  return toDateTime(time, 'local')?.toJSDate() ?? new Date(NaN);
}

export function messageDay(time: Date | string) {
  return toDateTime(messageDate(time), 'local')?.toISODate();
}
