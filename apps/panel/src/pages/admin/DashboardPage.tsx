import { DashboardWelcome } from "@/components/admin/dashboard/dashboard-welcome";
import { AdminSectionTitle } from "@/components/admin/layout/admin-page-header";
import { AdminEmptyState } from "@/components/admin/ui/admin-empty-state";
import { AdminErrorState } from "@/components/admin/ui/admin-error-state";
import { DashboardSkeleton } from "@/components/admin/ui/page-skeletons";
import { RelativeTime } from "@/components/admin/ui/relative-time";
import { formatBytes, api, type Stats } from "@/lib/harbor-api";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { Activity, Archive, ArrowRight, Clock, FolderKanban, HardDrive } from "lucide-react";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";

export default function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<Stats>("/api/v1/stats")
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load dashboard");
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const showSkeleton = useSkeletonGate(!stats && !error);
  if (error && !stats && !showSkeleton) {
    return <AdminErrorState message={error} onRetry={() => { setError(null); setStats(null); setReloadKey((n) => n + 1); }} />;
  }
  if (!stats || showSkeleton) {
    return (
      <div className="admin-content space-y-5">
        <DashboardWelcome />
        {showSkeleton ? <DashboardSkeleton /> : null}
      </div>
    );
  }

  const cards = [
    { label: "Projects", value: stats.projects.toLocaleString(), icon: FolderKanban },
    { label: "Backups", value: stats.backups.toLocaleString(), icon: Archive },
    { label: "Stored", value: formatBytes(stats.storage_bytes), icon: HardDrive },
    { label: "Last 24 hours", value: stats.backups_last_24h.toLocaleString(), icon: Clock },
  ];

  return (
    <div className="admin-content space-y-5">
      <DashboardWelcome />
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" data-layout="stat-grid">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="admin-card">
              <div className="admin-card-body">
                <div className="flex items-center gap-2">
                  <span className="admin-icon-well">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <p className="truncate text-xs font-medium text-gray-500 sm:text-sm">{card.label}</p>
                </div>
                <p className="mt-1.5 truncate text-xl font-semibold tracking-tight text-gray-900 dark:text-white">{card.value}</p>
              </div>
            </div>
          );
        })}
      </div>

      {stats.overdue_schedules > 0 && (
        <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm text-orange-800 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-200" role="status">
          {stats.overdue_schedules} expected backup{stats.overdue_schedules === 1 ? " is" : "s are"} overdue. Open a project to check its schedule.
        </div>
      )}
      {stats.failed_copies > 0 && (
        <div className="rounded-xl border border-error-500/30 bg-error-50 px-4 py-3 text-sm text-error-500 dark:bg-error-500/10" role="alert">
          {stats.failed_copies} destination {stats.failed_copies === 1 ? "copy" : "copies"} failed. Open Backups and use Copy again.
        </div>
      )}

      <div className="grid gap-4 xl:grid-cols-5">
        <section className="admin-card xl:col-span-3">
          <div className="admin-card-body">
            <AdminSectionTitle
              icon={Archive}
              title="Recent backups"
              actions={
                <Link to="/backups" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-300 dark:hover:text-brand-200">
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              }
            />
            {stats.recent_backups.length === 0 ? (
              <AdminEmptyState icon={Archive} title="No backups yet" description="Create a project, then upload a file or push one with the API." />
            ) : (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {stats.recent_backups.slice(0, 5).map((backup) => (
                  <li key={backup.id} className="flex items-start gap-3 py-3">
                    <span className="admin-icon-well">
                      <Archive className="h-4 w-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{backup.name}</p>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {backup.project_name} · {backup.kind} · {formatBytes(backup.size_bytes)}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-500"><RelativeTime value={backup.created_at} /></p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
        <section className="admin-card xl:col-span-2">
          <div className="admin-card-body">
            <AdminSectionTitle
              icon={Activity}
              title="Activity"
              actions={
                <Link to="/activity" className="inline-flex items-center gap-1 text-sm font-medium text-brand-600 hover:text-brand-700 dark:text-brand-300 dark:hover:text-brand-200">
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              }
            />
            {stats.recent_activity.length === 0 ? null : (
              <ul className="mt-3 space-y-3">
                {stats.recent_activity.slice(0, 5).map((event) => (
                  <li key={event.id} className="flex items-start gap-2.5">
                    <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-gray-900 capitalize dark:text-white">
                        {event.action.replaceAll(".", " ").replaceAll("_", " ")}
                      </p>
                      <p className="truncate text-xs text-gray-500">
                        {event.actor.replace(/^user:/, "").replace(/^key:/, "")} · <RelativeTime value={event.created_at} />
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
