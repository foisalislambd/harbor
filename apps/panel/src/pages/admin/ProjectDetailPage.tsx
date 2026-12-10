import { CopyAgentButton } from "@/components/admin/ui/copy-agent-button";
import { CopyButton } from "@/components/admin/ui/copy-button";
import { RelativeTime } from "@/components/admin/ui/relative-time";
import { SearchableMultiSelect } from "@/components/admin/ui/searchable-select";
import { useUnsavedChanges } from "@/hooks/use-unsaved-changes";
import { useAdminToast } from "@/components/admin/ui/admin-toast-provider";
import { useConfirm } from "@/hooks/use-confirm";
import { AdminPageHeader, AdminSectionTitle } from "@/components/admin/layout/admin-page-header";
import { ProviderLogo } from "@/components/provider-logo";
import { ProjectDetailSkeleton } from "@/components/admin/ui/page-skeletons";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { dangerButtonClass, fieldClass, labelClass, primaryButtonClass, quietButtonClass, solidDangerButtonClass } from "@/lib/fields";
import {
  api,
  formatBytes,
  type ApiKey,
  type Backup,
  type Destination,
  type DestinationList,
  type Project,
  type ReplicateResult,
  type Schedule,
  type Webhook,
} from "@/lib/harbor-api";
import { agentPrompt } from "@/lib/agent-prompt";
import { useExampleOrigin } from "@/lib/example-origin";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { SECTION_PAGE_SIZE, slicePage } from "@/lib/page-slice";
import { Archive, CalendarClock, Copy, KeyRound, Trash2, Webhook as WebhookIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";

function sameIds(left: string[], right: string[]) {
  return left.length === right.length && left.every((id, index) => id === right[index]);
}

function savedDestinationNames(project: Project, ids: string[]) {
  const names = ids.map((id) => project.destinations.find((item) => item.id === id)?.name).filter(Boolean);
  return names.length > 0 ? names.join(", ") : "the selected destinations";
}

function projectSnap(project: Project) {
  return JSON.stringify({
    name: project.name,
    description: project.description,
    status: project.status,
    retention_count: project.retention_count,
    retention_days: project.retention_days,
    quota_bytes: project.quota_bytes,
    destination_ids: [...(project.destination_ids ?? [])].sort(),
    destination_only: project.destination_only,
  });
}

function runClass(status: string) {
  if (status === "success") return "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500";
  if (status === "partial") return "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300";
  return "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500";
}

export default function ProjectDetailPage() {
  const { toast } = useAdminToast();
  const { confirm, dialog } = useConfirm();
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const origin = useExampleOrigin();
  const [project, setProject] = useState<Project | null>(null);
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [hooks, setHooks] = useState<Webhook[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [backups, setBackups] = useState<Backup[]>([]);
  const [backupTotal, setBackupTotal] = useState(0);
  const [freshToken, setFreshToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keyName, setKeyName] = useState("production");
  const [freshSecret, setFreshSecret] = useState<string | null>(null);
  const [hookUrl, setHookUrl] = useState("");
  const [scheduleName, setScheduleName] = useState("nightly");
  const [intervalHours, setIntervalHours] = useState(24);
  const [keyPage, setKeyPage] = useState(1);
  const [schedulePage, setSchedulePage] = useState(1);
  const [hookPage, setHookPage] = useState(1);
  const [backupPage, setBackupPage] = useState(1);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [savedDestinationIDs, setSavedDestinationIDs] = useState<string[]>([]);
  const [savedDestinationOnly, setSavedDestinationOnly] = useState(false);
  const [copying, setCopying] = useState(false);
  const [copyNote, setCopyNote] = useState<string | null>(null);
  const [baseline, setBaseline] = useState("");
  const dirty = Boolean(project && baseline && projectSnap(project) !== baseline);
  useUnsavedChanges(dirty);

  async function load() {
    const [projectRes, keyRes, hookRes, scheduleRes, backupRes, destinationRes] = await Promise.all([
      api<Project>(`/api/v1/projects/${projectId}`),
      api<{ items: ApiKey[] }>(`/api/v1/projects/${projectId}/keys`),
      api<{ items: Webhook[] }>(`/api/v1/projects/${projectId}/webhooks`),
      api<{ items: Schedule[] }>(`/api/v1/projects/${projectId}/schedules`),
      api<{ items: Backup[]; total: number }>(`/api/v1/backups?project_id=${projectId}&limit=${SECTION_PAGE_SIZE}&offset=${(backupPage - 1) * SECTION_PAGE_SIZE}`),
      api<DestinationList>("/api/v1/destinations"),
    ]);
    setProject(projectRes);
    setBaseline(projectSnap(projectRes));
    setSavedDestinationIDs(projectRes.destination_ids ?? []);
    setSavedDestinationOnly(projectRes.destination_only);
    setKeys(keyRes.items);
    setHooks(hookRes.items);
    setSchedules(scheduleRes.items);
    setBackups(backupRes.items);
    setBackupTotal(backupRes.total);
    setDestinations(destinationRes.items);
  }

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      api<Project>(`/api/v1/projects/${projectId}`),
      api<{ items: ApiKey[] }>(`/api/v1/projects/${projectId}/keys`),
      api<{ items: Webhook[] }>(`/api/v1/projects/${projectId}/webhooks`),
      api<{ items: Schedule[] }>(`/api/v1/projects/${projectId}/schedules`),
      api<{ items: Backup[]; total: number }>(`/api/v1/backups?project_id=${projectId}&limit=${SECTION_PAGE_SIZE}&offset=${(backupPage - 1) * SECTION_PAGE_SIZE}`),
      api<DestinationList>("/api/v1/destinations"),
    ])
      .then(([projectRes, keyRes, hookRes, scheduleRes, backupRes, destinationRes]) => {
        if (cancelled) return;
        setProject(projectRes);
        setBaseline(projectSnap(projectRes));
        setSavedDestinationIDs(projectRes.destination_ids ?? []);
        setSavedDestinationOnly(projectRes.destination_only);
        setKeys(keyRes.items);
        setHooks(hookRes.items);
        setSchedules(scheduleRes.items);
        setBackups(backupRes.items);
        setBackupTotal(backupRes.total);
        setDestinations(destinationRes.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load project");
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, backupPage]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!project) return;
    setError(null);
    try {
      const updated = await api<Project>(`/api/v1/projects/${project.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: project.name,
          description: project.description,
          status: project.status,
          retention_count: Number(project.retention_count),
          retention_days: Number(project.retention_days),
          quota_bytes: Number(project.quota_bytes),
          destination_ids: project.destination_ids,
          destination_only: project.destination_only,
        }),
      });
      setProject(updated);
      setBaseline(projectSnap(updated));
      setSavedDestinationIDs(updated.destination_ids ?? []);
      setSavedDestinationOnly(updated.destination_only);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const key = await api<ApiKey>(`/api/v1/projects/${projectId}/keys`, {
        method: "POST",
        body: JSON.stringify({ name: keyName }),
      });
      setFreshToken(key.token ?? null);
      setKeyName("");
      toast({ title: "API key created", description: "Copy it now. Harbor will not show it again." });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create key");
    }
  }

  const showSkeleton = useSkeletonGate(!project && !error);
  if (error && !project && !showSkeleton) return <p className="text-sm text-error-500">{error}</p>;

  return (
    <div className="admin-content space-y-6">
      {dialog}
      <AdminPageHeader
        title={project && !showSkeleton ? project.name : <span className={`${showSkeleton ? "admin-skeleton" : ""} block h-7 w-48 rounded-md`} aria-hidden />}
        actions={
          <button
            type="button"
            className={solidDangerButtonClass}
            disabled={!project}
            onClick={() => {
              if (!project) return;
              confirm({
                title: `Delete ${project.name}?`,
                description: "Every backup in this project is deleted. Remote copies are removed when nothing else needs them.",
                confirmLabel: "Delete project",
                onConfirm: () => {
                  void api(`/api/v1/projects/${project.id}`, { method: "DELETE" })
                    .then(() => navigate("/projects"))
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete project"));
                },
              });
            }}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
            Delete project
          </button>
        }
      />
      {error && <p className="text-sm text-error-500">{error}</p>}
      {showSkeleton && <ProjectDetailSkeleton />}
      {project && !showSkeleton && <>
      {project.quota_bytes > 0 && project.used_bytes > project.quota_bytes && (
        <p className="text-sm text-orange-700 dark:text-orange-300">
          This project is over its quota. New uploads are rejected until you raise the quota or delete backups.
        </p>
      )}

      <form onSubmit={save} className="admin-card" data-layout="project-form">
        <div className="admin-card-body grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className={labelClass}>Name</span>
            <input className={fieldClass} value={project.name} onChange={(e) => setProject({ ...project, name: e.target.value })} />
          </label>
          <label className="block">
            <span className={labelClass}>Status</span>
            <select className={fieldClass} value={project.status} onChange={(e) => setProject({ ...project, status: e.target.value as Project["status"] })}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
            </select>
          </label>
          <label className="block md:col-span-2">
            <span className={labelClass}>Description</span>
            <input className={fieldClass} value={project.description} onChange={(e) => setProject({ ...project, description: e.target.value })} />
          </label>
          <label className="block">
            <span className={labelClass}>Keep last N</span>
            <input className={fieldClass} type="number" min={0} value={project.retention_count} onChange={(e) => setProject({ ...project, retention_count: Number(e.target.value) })} />
          </label>
          <label className="block">
            <span className={labelClass}>Keep days</span>
            <input className={fieldClass} type="number" min={0} value={project.retention_days} onChange={(e) => setProject({ ...project, retention_days: Number(e.target.value) })} />
          </label>
          <label className="block">
            <span className={labelClass}>Quota GB</span>
            <input
              className={fieldClass}
              type="number"
              min={0}
              step="0.1"
              value={Math.round((project.quota_bytes / 1024 ** 3) * 1000) / 1000}
              onChange={(e) => setProject({ ...project, quota_bytes: Math.round(Number(e.target.value) * 1024 ** 3) })}
            />
          </label>
          <div className="md:col-span-2">
            <SearchableMultiSelect
              label="Destinations"
              options={destinations.map((destination) => ({
                id: destination.id,
                label: destination.name,
                keywords: destination.provider_name || destination.provider,
                icon: <ProviderLogo id={destination.provider} />,
              }))}
              value={project.destination_ids ?? []}
              onChange={(destination_ids) => setProject({ ...project, destination_ids })}
              placeholder="Search by name or provider"
              hint="Each backup is uploaded to every destination you select."
              empty={<>No destinations yet. Add one on the <Link to="/destinations" className="font-medium text-brand-600 dark:text-brand-300">Destinations</Link> page.</>}
            />
          </div>
          <label className="flex items-start gap-3 md:col-span-2">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 accent-brand-500"
              checked={project.destination_only}
              onChange={(e) => setProject({ ...project, destination_only: e.target.checked })}
            />
            <span>
              <span className={labelClass}>Destination only</span>
              <span className="block text-xs text-gray-500">
                Do not keep a local copy. Harbor uploads the archive to the selected destinations, then deletes the temporary file. Download and retention use those destinations.
              </span>
            </span>
          </label>
          {project.destination_only && project.destination_ids.length === 0 && (
            <p className="text-sm text-error-500 md:col-span-2">Select at least one destination for a destination-only project.</p>
          )}
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            {dirty && <p className="text-sm text-gray-500">Unsaved changes</p>}
            <button className={`${primaryButtonClass} w-full sm:w-auto`} type="submit" disabled={!dirty || (project.destination_only && project.destination_ids.length === 0)}>Save project</button>
          </div>
        </div>
      </form>

      {savedDestinationIDs.length > 0 && (
        <section className="admin-card">
          <div className="admin-card-body space-y-3">
            <AdminSectionTitle
              icon={Copy}
              title="Copy stored backups"
              description={savedDestinationOnly
                ? "New destination-only backups are uploaded when they arrive and are not kept on this machine. This sends backups that are still stored here to every selected destination."
                : `New backups are copied when they arrive. This sends the ones already stored on this machine to ${savedDestinationNames(project, savedDestinationIDs)}.`}
            />
            {(!sameIds(project.destination_ids, savedDestinationIDs) || project.destination_only !== savedDestinationOnly) && (
              <p className="text-sm text-gray-500">Save the project first so this uses the destinations you just chose.</p>
            )}
            <button
              type="button"
              className={quietButtonClass}
              disabled={copying || !sameIds(project.destination_ids, savedDestinationIDs) || project.destination_only !== savedDestinationOnly}
              onClick={() => {
                setCopying(true);
                setCopyNote(null);
                setError(null);
                void api<ReplicateResult>(`/api/v1/projects/${project.id}/replicate`, { method: "POST" })
                  .then((result) => {
                    const parts = [`${result.copied} copied`];
                    if (result.already) parts.push(`${result.already} already there`);
                    if (result.partial) parts.push(`${result.partial} partially copied`);
                    if (result.skipped) parts.push(`${result.skipped} stayed local because free storage is full`);
                    if (result.failed) parts.push(`${result.failed} failed`);
                    setCopyNote(parts.join(", ") + ".");
                    return load();
                  })
                  .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not copy backups"))
                  .finally(() => setCopying(false));
              }}
            >
              {copying ? "Copying…" : "Copy stored backups"}
            </button>
            {copyNote && <p className="text-sm text-gray-600 dark:text-gray-300">{copyNote}</p>}
          </div>
        </section>
      )}

      <section className="admin-card">
        <div className="admin-card-body space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
              <span className="admin-icon-well">
                <KeyRound className="h-4 w-4" aria-hidden />
              </span>
              API keys
            </h2>
            <CopyAgentButton prompt={agentPrompt(origin, project.name)} />
          </div>
          {freshToken && (
            <div className="flex items-start gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm break-all text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
              <p className="min-w-0 flex-1">{freshToken}</p>
              <CopyButton value={freshToken} label="API key" />
            </div>
          )}
          <form onSubmit={createKey} className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input className={`${fieldClass} sm:max-w-xs`} placeholder="Key name" required value={keyName} onChange={(e) => setKeyName(e.target.value)} />
            <button className={`${primaryButtonClass} w-full shrink-0 sm:w-auto`} type="submit">Create key</button>
          </form>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {slicePage(keys, keyPage, SECTION_PAGE_SIZE).rows.map((key) => (
              <li key={key.id} className="flex flex-col gap-2 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate font-medium text-gray-900 dark:text-white">{key.name}</p>
                  <p className="admin-break text-xs text-gray-500">{key.prefix}… · {key.scopes} · last used <RelativeTime value={key.last_used_at} /></p>
                </div>
                <button
                  type="button"
                  className={dangerButtonClass}
                  onClick={() => {
                    void api(`/api/v1/projects/${projectId}/keys/${key.id}`, { method: "DELETE" }).then(load).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not revoke key"));
                  }}
                >
                  Revoke
                </button>
              </li>
            ))}
          </ul>
          <AdminPagination
            page={slicePage(keys, keyPage, SECTION_PAGE_SIZE).page}
            pageCount={slicePage(keys, keyPage, SECTION_PAGE_SIZE).pageCount}
            total={keys.length}
            pageSize={SECTION_PAGE_SIZE}
            onPageChange={setKeyPage}
          />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="admin-card">
          <div className="admin-card-body space-y-4">
            <AdminSectionTitle icon={CalendarClock} title="Expected schedule" description="Harbor marks a schedule overdue when no backup arrives within the interval." />
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void api(`/api/v1/projects/${projectId}/schedules`, {
                  method: "POST",
                  body: JSON.stringify({ name: scheduleName, interval_hours: Number(intervalHours) }),
                }).then(load).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add schedule"));
              }}
            >
              <input className={fieldClass} value={scheduleName} onChange={(e) => setScheduleName(e.target.value)} required />
              <input className={fieldClass} type="number" min={1} value={intervalHours} onChange={(e) => setIntervalHours(Number(e.target.value))} />
              <button className={quietButtonClass} type="submit">Add schedule</button>
            </form>
            <ul className="space-y-2 text-sm">
              {slicePage(schedules, schedulePage, SECTION_PAGE_SIZE).rows.map((schedule) => (
                <li key={schedule.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="admin-break min-w-0">
                    {schedule.name} · every {schedule.interval_hours}h · {schedule.overdue ? "overdue" : "on time"}
                  </span>
                  <button type="button" className={dangerButtonClass} onClick={() => void api(`/api/v1/projects/${projectId}/schedules/${schedule.id}`, { method: "DELETE" }).then(load).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not remove schedule"))}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            <AdminPagination
              page={slicePage(schedules, schedulePage, SECTION_PAGE_SIZE).page}
              pageCount={slicePage(schedules, schedulePage, SECTION_PAGE_SIZE).pageCount}
              total={schedules.length}
              pageSize={SECTION_PAGE_SIZE}
              onPageChange={setSchedulePage}
            />
          </div>
        </section>
        <section className="admin-card">
          <div className="admin-card-body space-y-4">
            <AdminSectionTitle icon={WebhookIcon} title="Webhooks" description="Harbor POSTs JSON and signs the body with an X-Harbor-Signature header. The signing secret is shown once." />
            {freshSecret && (
              <div className="flex items-start gap-2 rounded-xl bg-brand-50 p-3 text-xs break-all text-brand-800 dark:bg-brand-500/10 dark:text-brand-200">
                <p className="min-w-0 flex-1">Signing secret: {freshSecret}</p>
                <CopyButton value={freshSecret} label="signing secret" />
              </div>
            )}
            <form
              className="flex flex-col gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void api<Webhook>(`/api/v1/projects/${projectId}/webhooks`, {
                  method: "POST",
                  body: JSON.stringify({ url: hookUrl }),
                }).then((hook) => {
                  setFreshSecret(hook.secret ?? null);
                  setHookUrl("");
                  return load();
                }).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not add webhook"));
              }}
            >
              <input className={fieldClass} placeholder="https://example.com/hooks/harbor" value={hookUrl} onChange={(e) => setHookUrl(e.target.value)} required />
              <button className={quietButtonClass} type="submit">Add webhook</button>
            </form>
            <ul className="space-y-3 text-sm">
              {slicePage(hooks, hookPage, SECTION_PAGE_SIZE).rows.map((hook) => (
                <li key={hook.id} className="space-y-1">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <span className="admin-break min-w-0">{hook.url}</span>
                    <button type="button" className={dangerButtonClass} onClick={() => void api(`/api/v1/projects/${projectId}/webhooks/${hook.id}`, { method: "DELETE" }).then(load).catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not remove webhook"))}>
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <AdminPagination
              page={slicePage(hooks, hookPage, SECTION_PAGE_SIZE).page}
              pageCount={slicePage(hooks, hookPage, SECTION_PAGE_SIZE).pageCount}
              total={hooks.length}
              pageSize={SECTION_PAGE_SIZE}
              onPageChange={setHookPage}
            />
          </div>
        </section>
      </div>

      <section className="admin-card">
        <div className="admin-card-body">
          <AdminSectionTitle
            icon={Archive}
            title="Latest backups"
            actions={
              <Link to={`/backups?project_id=${project.id}`} className="text-sm font-medium text-brand-600 dark:text-brand-300">
                Open in backups
              </Link>
            }
          />
          <ul className="mt-3 divide-y divide-gray-100 text-sm dark:divide-gray-800">
            {backups.map((backup, index) => (
              <li key={backup.id} className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3" data-layout={index === 0 ? "project-backup" : undefined}>
                <span className="min-w-0">
                  <span className="block truncate">{backup.name}</span>
                  <span className="mt-1 flex flex-wrap gap-1">
                    {backup.destination_only && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">Destination only</span>}
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${runClass(backup.run_status)}`}>{backup.run_status}</span>
                  </span>
                </span>
                <span className="shrink-0 text-gray-500">{formatBytes(backup.size_bytes)} · <RelativeTime value={backup.created_at} /></span>
              </li>
            ))}
            {backups.length === 0 && <li className="py-2 text-gray-500">Nothing stored for this project yet.</li>}
          </ul>
          <AdminPagination
            page={backupPage}
            pageCount={Math.max(1, Math.ceil(backupTotal / SECTION_PAGE_SIZE))}
            total={backupTotal}
            pageSize={SECTION_PAGE_SIZE}
            onPageChange={setBackupPage}
          />
        </div>
      </section>
      </>}
    </div>
  );
}
