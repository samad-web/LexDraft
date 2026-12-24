// "Get a demo" (/signup?intent=demo) shows the owner's Google Calendar
// booking page ("DifAi demo"). Google collects the visitor's details, books
// the slot, adds a Meet link and emails the confirmation.

/** Short share link, for "open in a new tab". */
export const DEMO_CALENDAR_URL = 'https://calendar.app.google/Gb17wpbizdyMUT6ZA';

/** The same page in Google's embeddable form (?gv=true is Google's own
 *  website-embed flag; without it the page refuses to load in a frame). */
export const DEMO_CALENDAR_EMBED_URL =
  'https://calendar.google.com/calendar/appointments/schedules/AcZssZ0ISq6q75YkNqBbwqo0mP1U4hzb9tYANqh92qNeaKNTzH-5xXyvqVPH0KJcMXz40-78QfWEdaTT?gv=true';
