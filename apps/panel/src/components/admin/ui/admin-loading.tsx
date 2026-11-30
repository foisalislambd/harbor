type Props = {
  message?: string;
  className?: string;
  fullHeight?: boolean;
};

export function AdminLoading({
  message = "Loading…",
  className = "",
  fullHeight = false,
}: Props) {
  return (
    <div
      className={`flex items-center justify-center ${fullHeight ? "h-dvh w-full" : "min-h-[50vh]"} ${className}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <div className="flex w-full max-w-3xl flex-col gap-3 px-1">
        <div className="admin-skeleton h-8 w-40 rounded-lg" />
        <div className="admin-skeleton h-28 w-full rounded-xl" />
        <div className="admin-skeleton h-28 w-full rounded-xl" />
        <p className="text-sm text-gray-500 dark:text-gray-400">{message}</p>
      </div>
    </div>
  );
}
