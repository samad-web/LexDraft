/** Today's date in India (YYYY-MM-DD). `new Date().toISOString().slice(0, 10)` is the UTC day: yesterday between 00:00 and 05:30 IST. */
export function istToday(now = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** The India day (YYYY-MM-DD) of an instant. */
export function istDayOf(iso: string | Date): string {
  return istToday(new Date(iso));
}
