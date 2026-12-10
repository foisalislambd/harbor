import { cn } from "@/lib/cn";
import type { ReactNode } from "react";

type BoxProps = {
  className?: string;
};

/** Shimmer block. Decorative; the surrounding region carries the loading name. */
export function Skeleton({ className }: BoxProps) {
  return <span className={cn("admin-skeleton block rounded-md", className)} aria-hidden />;
}

/** One text line. Default height matches `text-sm` (20px). */
export function SkeletonText({ className }: BoxProps) {
  return <Skeleton className={cn("h-5 w-full max-w-xs", className)} />;
}

/** Same footprint as `.admin-icon-well` (28px). */
export function SkeletonIcon({ className }: BoxProps) {
  return <Skeleton className={cn("h-7 w-7 shrink-0 rounded-lg", className)} />;
}

/** Round mark the size of a provider logo well. */
export function SkeletonAvatar({ className }: BoxProps) {
  return <Skeleton className={cn("h-11 w-11 shrink-0 rounded-lg", className)} />;
}

/** 36px control, the same height as compact fields and buttons. */
export function SkeletonButton({ className }: BoxProps) {
  return <Skeleton className={cn("skeleton-control h-9 w-28 rounded-lg", className)} />;
}

export function SkeletonField({ className, labelWidth = "w-24" }: BoxProps & { labelWidth?: string }) {
  return (
    <span className={cn("block", className)}>
      <SkeletonText className={cn("mb-1 h-[1.125rem]", labelWidth)} />
      <Skeleton className="skeleton-control admin-field h-9 w-full rounded-lg" />
    </span>
  );
}

export function SkeletonStatCard() {
  return (
    <div className="admin-card" data-layout="stat-card">
      <div className="admin-card-body">
        <div className="flex items-center gap-2">
          <SkeletonIcon />
          <SkeletonText className="h-5 w-24" />
        </div>
        <Skeleton className="mt-1.5 h-7 w-16" />
      </div>
    </div>
  );
}

export function SkeletonTable({
  columns,
  rows = 4,
  className,
}: {
  columns: string[];
  rows?: number;
  className?: string;
}) {
  return (
    <div className={cn("hidden overflow-x-auto md:block", className)} data-layout="table">
      <table className="admin-table w-full text-left text-sm">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} className="px-4 py-3 font-medium">
                {column ? <SkeletonText className="h-4 w-16" /> : <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
          {Array.from({ length: rows }, (_, index) => (
            <tr key={index} data-layout={index === 0 ? "table-row" : undefined}>
              {columns.map((column) => (
                <td key={column || "actions"} className="px-4 py-3">
                  <SkeletonText className="h-5 w-24" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SkeletonCardList({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <ul className={cn("divide-y divide-gray-100 md:hidden dark:divide-gray-800", className)} data-layout="card-list">
      {Array.from({ length: rows }, (_, index) => (
        <li key={index} className="space-y-2 px-4 py-4" data-layout={index === 0 ? "card-row" : undefined}>
          <div className="flex items-center gap-2">
            <SkeletonIcon />
            <SkeletonText className="h-5 w-40" />
          </div>
          <SkeletonText className="h-4 w-56" />
          <SkeletonText className="h-4 w-32" />
        </li>
      ))}
    </ul>
  );
}

export function SkeletonRegion({
  name,
  label = "Loading…",
  className,
  children,
}: {
  name: string;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className} role="status" aria-live="polite" aria-busy="true" data-skeleton={name}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
