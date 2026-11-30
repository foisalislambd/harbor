const minute = 60_000;
const hour = 60 * minute;
const day = 24 * hour;

export function formatAbsolute(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function formatRelative(value?: string | null, now = Date.now()): string {
  if (!value) return "—";
  const date = new Date(value);
  const time = date.getTime();
  if (Number.isNaN(time)) return value;
  const delta = now - time;
  const future = delta < 0;
  const span = Math.abs(delta);
  const phrase = (count: number, unit: string) => {
    const label = `${count} ${unit}${count === 1 ? "" : "s"}`;
    return future ? `in ${label}` : `${label} ago`;
  };
  if (span < minute) return future ? "in a moment" : "just now";
  if (span < hour) return phrase(Math.floor(span / minute), "minute");
  if (span < day) return phrase(Math.floor(span / hour), "hour");
  if (span < 7 * day) return phrase(Math.floor(span / day), "day");
  return formatAbsolute(value);
}
