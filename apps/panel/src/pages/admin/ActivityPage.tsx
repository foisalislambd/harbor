import { AdminPageHeader } from "@/components/admin/layout/admin-page-header";
import { AdminEmptyState } from "@/components/admin/ui/admin-empty-state";
import { ActivitySkeleton } from "@/components/admin/ui/page-skeletons";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { AdminErrorState } from "@/components/admin/ui/admin-error-state";
import { fieldClass } from "@/lib/fields";
import { RelativeTime } from "@/components/admin/ui/relative-time";
import { api, type AuditEvent } from "@/lib/harbor-api";
import { ADMIN_PAGE_SIZE } from "@/lib/page-slice";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { Activity, Archive, FolderPlus, KeyRound, Server, UserRound, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

const actions: Record<string, { label: string; icon: LucideIcon }> = {
  "backup.created": { label: "Backup created", icon: Archive },
  "key.created": { label: "API key created", icon: KeyRound },
  "project.created": { label: "Project created", icon: FolderPlus },
  "instance.setup": { label: "Instance set up", icon: Server },
};

function actionOf(action: string) {
  return actions[action] ?? {
    label: action.replaceAll(".", " ").replaceAll("_", " "),
    icon: Activity,
  };
}

function actorLabel(actor: string) {
  if (actor.startsWith("user:")) return actor.slice(5);
  if (actor.startsWith("key:")) return actor.slice(4);
  return actor;
}

export default function ActivityPage() {
  const [items, setItems] = useState<AuditEvent[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [applied, setApplied] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ limit: String(ADMIN_PAGE_SIZE), offset: String((page - 1) * ADMIN_PAGE_SIZE) });
    if (applied) params.set("q", applied);
    api<{ items: AuditEvent[]; total: number }>(`/api/v1/audit?${params.toString()}`)
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load activity");
      });
    return () => {
      cancelled = true;
    };
  }, [page, applied, attempt]);

  const showSkeleton = useSkeletonGate(!items && !error);
  if (error && !items && !showSkeleton) {
    return <AdminErrorState message={error} onRetry={() => { setError(null); setAttempt((n) => n + 1); }} />;
  }

  return (
    <div className="admin-content space-y-6">
      <AdminPageHeader
        title="Activity"
      />
      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
          setApplied(query.trim());
        }}
      >
        <label className="block min-w-0 flex-1">
          <span className="sr-only">Search activity</span>
          <input className={fieldClass} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search action, actor, or detail" />
        </label>
        <button type="submit" className="admin-btn admin-btn-secondary w-full sm:w-auto">Search</button>
      </form>
      {showSkeleton ? <ActivitySkeleton /> : !items ? null : items.length === 0 ? (
        <div className="admin-card">
          <AdminEmptyState icon={Activity} title="No activity yet" description="Sign-ins, new projects, and stored backups show up here." />
        </div>
      ) : (
        <div className="admin-card min-w-0 overflow-hidden">
          <ul className="divide-y divide-gray-100 md:hidden dark:divide-gray-800">
            {items.map((event) => {
              const action = actionOf(event.action);
              const Icon = action.icon;
              return (
                <li key={event.id} className="space-y-1.5 px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <span className="inline-flex min-w-0 items-center gap-2 font-medium text-gray-900 dark:text-white">
                      <span className="admin-icon-well h-8 w-8 shrink-0 rounded-md">
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                      </span>
                      <span className="truncate">{action.label}</span>
                    </span>
                    <RelativeTime value={event.created_at} className="shrink-0 text-xs text-gray-500" />
                  </div>
                  <p className="admin-break text-sm text-gray-700 dark:text-gray-200">{actorLabel(event.actor)}</p>
                  <p className="admin-break text-sm text-gray-500">{event.meta || event.target || "—"}</p>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto md:block">
          <table className="admin-table w-full min-w-[640px] text-left text-sm">
            <thead>
              <tr>
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
                <th className="px-4 py-2.5 font-medium">Actor</th>
                <th className="px-4 py-2.5 font-medium">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {items.map((event) => {
                const action = actionOf(event.action);
                const Icon = action.icon;
                const actor = actorLabel(event.actor);
                return (
                  <tr key={event.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-gray-500"><RelativeTime value={event.created_at} /></td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2 font-medium text-gray-900 dark:text-white">
                        <span className="admin-icon-well h-7 w-7 rounded-md">
                          <Icon className="h-3.5 w-3.5" aria-hidden />
                        </span>
                        {action.label}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2 text-gray-700 dark:text-gray-200">
                        <UserRound className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden />
                        <span className="truncate">{actor}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{event.meta || event.target || "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
          <AdminPagination
            page={page}
            pageCount={Math.max(1, Math.ceil(total / ADMIN_PAGE_SIZE))}
            total={total}
            pageSize={ADMIN_PAGE_SIZE}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}
