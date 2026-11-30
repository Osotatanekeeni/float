// Calendar dates ("YYYY-MM-DD") are formatted in UTC so the host timezone can never move them a day.
const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" });
    cache.set(key, f);
  }
  return f;
}

const at = (date: string) => new Date(`${date}T00:00:00Z`);

/** "22 Nov", or "22 Nov 2027" with the year. */
export function formatDay(date: string, options: { year?: boolean } = {}): string {
  return formatter({ day: "numeric", month: "short", ...(options.year && { year: "numeric" }) }).format(at(date));
}

/** "Thursday 5 November". */
export function formatLongDay(date: string): string {
  return formatter({ weekday: "long", day: "numeric", month: "long" }).format(at(date)).replace(",", "");
}
