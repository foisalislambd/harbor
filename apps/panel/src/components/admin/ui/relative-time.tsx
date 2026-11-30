import { formatAbsolute, formatRelative } from "@/lib/relative-time";

export function RelativeTime({ value, className = "" }: { value?: string | null; className?: string }) {
  const absolute = formatAbsolute(value);
  return (
    <time dateTime={value || undefined} title={absolute} className={className}>
      {formatRelative(value)}
    </time>
  );
}
