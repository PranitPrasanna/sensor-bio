// Value-free metadata for deciding whether a person's data exists on a day.
const formatters = new Map();
export function dateFormatter(timeZone = 'UTC') {
  if (formatters.has(timeZone)) return formatters.get(timeZone);
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  if (formatters.size >= 32) formatters.delete(formatters.keys().next().value);
  formatters.set(timeZone, formatter);
  return formatter;
}
export function dayAt(value, timeZone = 'UTC') {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return null;
  const parts = dateFormatter(timeZone).formatToParts(d);
  const get = type => parts.find(p => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}
export function validDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === day;
}
export function shiftDay(day, offset) {
  return new Date(Date.parse(`${day}T12:00:00Z`) + offset * 86400000).toISOString().slice(0, 10);
}
export function readingDay(reading, timeZone = 'UTC') {
  const sourceDay = /^day:(\d{4}-\d{2}-\d{2})$/.exec(reading?.eventId || '')?.[1];
  return sourceDay && validDay(sourceDay) ? sourceDay : dayAt(reading?.recordedAt, timeZone);
}
export function dataAvailability(readings = [], { day, timeZone = 'UTC', now = Date.now() } = {}) {
  dateFormatter(timeZone);
  const today = dayAt(now, timeZone), selectedDay = day === undefined ? today : day;
  if (!validDay(selectedDay)) throw new RangeError('day must be a valid YYYY-MM-DD date.');
  const counts = new Map();
  for (const reading of readings || []) {
    const date = readingDay(reading, timeZone);
    if (date) counts.set(date, (counts.get(date) || 0) + 1);
  }
  const readingCount = counts.get(selectedDay) || 0;
  return { day: selectedDay, today, timeZone, hasData: readingCount > 0, readingCount,
    message: readingCount ? null : selectedDay === today ? 'No data available today.' : `No data available for ${selectedDay}.`,
    availableDays: [...counts].sort(([a], [b]) => b.localeCompare(a)).map(([date, count]) => ({ day: date, readingCount: count })) };
}
