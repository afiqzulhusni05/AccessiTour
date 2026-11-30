/** Friendly dates and guide hours for trips, e.g. "Mon, 30 Nov – Wed, 2 Dec" and "10:00–14:00". */

/** A date range in the reader's language, with weekdays; one day is shown once. */
export function dateRange(lang: string, start: string, end: string): string {
  const f = (d: string) => new Date(`${d}T00:00`).toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short" });
  return start === end ? f(start) : `${f(start)} – ${f(end)}`;
}

/** The guide's hours for a trip: null for full days, else "HH:MM–HH:MM" (short sessions share one time slot). */
export function guideHours(trip: { segments: { service_type: string; start_time?: string | null; end_time?: string | null }[] }): string | null {
  const s = trip.segments.find((x) => x.service_type === "MICRO" && x.start_time && x.end_time);
  return s ? `${s.start_time!.slice(0, 5)}–${s.end_time!.slice(0, 5)}` : null;
}

/** When something was made, e.g. "30 Nov, 21:14": tells two trips (or bookings) to the same city apart. "" if unknown. */
export function madeAt(lang: string, iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString(lang, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}
