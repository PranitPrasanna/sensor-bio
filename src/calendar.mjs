// One planning path for dashboard edits, SDK ingestion and Sensor Bio refreshes.
import { adaptCalendar, baseEvents } from './twin.mjs';
import { computeInsights } from './insights.mjs';
import { dayAt, readingDay } from './availability.mjs';

export function applyCalendarPlan(profile, { now = Date.now(), timeZone = profile.prefs.calendarTimeZone || 'UTC' } = {}) {
  const prefs = profile.prefs, today = dayAt(now, timeZone);
  const latest = field => [...profile.readings].reverse().find(r => r[field] != null && readingDay(r, timeZone) === today)?.[field] ?? null;
  const insight = computeInsights(profile.readings, { now, timeZone }).today;
  const stress = latest('stress') ?? insight?.stress ?? null, fatigue = latest('fatigue') ?? insight?.fatigue ?? null;
  if (stress === null && fatigue === null) {
    prefs.calendarSummary = 'No data available today. Your saved schedule is kept; automatic adjustment resumes when new scores arrive.';
    return false;
  }
  const source = prefs.baseCalendar ?? baseEvents(prefs.calendar, prefs.unscheduled);
  const result = adaptCalendar(stress ?? 0, fatigue ?? 0, source);
  Object.assign(prefs, { baseCalendar: source, calendar: result.events, unscheduled: result.unscheduled,
    adapted: result.adapted, calendarSummary: result.summary });
  return true;
}
