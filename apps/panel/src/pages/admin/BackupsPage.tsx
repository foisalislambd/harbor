import { AdminPageHeader } from "@/components/admin/layout/admin-page-header";
import { AdminEmptyState } from "@/components/admin/ui/admin-empty-state";
import { AdminErrorState } from "@/components/admin/ui/admin-error-state";
import { BackupsTableSkeleton } from "@/components/admin/ui/page-skeletons";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { useAdminToast } from "@/components/admin/ui/admin-toast-provider";
import { useConfirm } from "@/hooks/use-confirm";
import { CopyButton } from "@/components/admin/ui/copy-button";
import { RelativeTime } from "@/components/admin/ui/relative-time";
import { SearchableSelect } from "@/components/admin/ui/searchable-select";
import { dangerButtonClass, fieldClass, labelClass, primaryButtonClass, quietButtonClass } from "@/lib/fields";
import { api, downloadBackup, formatBytes, type Backup, type Project } from "@/lib/harbor-api";
import { ADMIN_PAGE_SIZE } from "@/lib/page-slice";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { Archive, Download, FileUp, Search, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";

const pageSize = ADMIN_PAGE_SIZE;

function copyLabel(status: string) {
  if (status === "synced") return "Success";
  if (status === "skipped") return "Skipped";
  if (status === "failed") return "Failed";
  return status;
}

function runClass(status: string) {
  if (status === "success") return "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500";
  if (status === "partial") return "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300";
  return "bg-error-50 text-error-600 dark:bg-error-500/15 dark:text-error-500";
}

export default function BackupsPage() {
  const { toast } = useAdminToast();
  const { confirm, dialog } = useConfirm();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") ?? "";
  const projectId = params.get("project_id") ?? "";
  const kindFilter = params.get("kind") ?? "";
  const page = Math.max(1, Number.parseInt(params.get("page") || "1", 10) || 1);
  const [draftQuery, setDraftQuery] = useState(q);
  const [seenQuery, setSeenQuery] = useState(q);
  if (q !== seenQuery) {
    setSeenQuery(q);
    setDraftQuery(q);
  }
  const [projects, setProjects] = useState<Project[]>([]);
  const [items, setItems] = useState<Backup[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadProject, setUploadProject] = useState(projectId);
  const [seenProject, setSeenProject] = useState(projectId);
  if (projectId !== seenProject) {
    setSeenProject(projectId);
    setUploadProject(projectId);
  }
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [kind, setKind] = useState("archive");
  const [uploading, setUploading] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const requestId = useRef(0);

  async function load(nextQ = q, nextProject = projectId, nextPage = page) {
    const query = new URLSearchParams();
    if (nextQ) query.set("q", nextQ);
    if (nextProject) query.set("project_id", nextProject);
    if (kindFilter) query.set("kind", kindFilter);
    query.set("limit", String(pageSize));
    query.set("offset", String((nextPage - 1) * pageSize));
    const id = ++requestId.current;
    const res = await api<{ items: Backup[]; total: number }>(`/api/v1/backups?${query.toString()}`);
    if (id !== requestId.current) return;
    setItems(res.items);
    setTotal(res.total);
  }

  useEffect(() => {
    api<{ items: Project[] }>("/api/v1/projects")
      .then((res) => setProjects(res.items))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load projects"));
  }, []);

  useEffect(() => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (projectId) query.set("project_id", projectId);
    if (kindFilter) query.set("kind", kindFilter);
    query.set("limit", String(pageSize));
    query.set("offset", String((page - 1) * pageSize));
    const id = ++requestId.current;
    api<{ items: Backup[]; total: number }>(`/api/v1/backups?${query.toString()}`)
      .then((res) => {
        if (id !== requestId.current) return;
        setItems(res.items);
        setTotal(res.total);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load backups"));
  }, [q, projectId, kindFilter, page]);

  async function upload(e: React.FormEvent) {
    e.preventDefault();
    if (!file || !uploadProject) return;
    setUploading(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("name", file.name);
      body.set("kind", kind);
      body.set("source", "panel");
      await api(`/api/v1/projects/${uploadProject}/backups`, { method: "POST", body });
      setFile(null);
      setFileKey((value) => value + 1);
      toast({ title: "Backup stored", description: file.name });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  function copyAgain(backup: Backup) {
    setError(null);
    void api(`/api/v1/backups/${backup.id}/replicate`, { method: "POST" })
      .then(() => {
        toast({ title: "Copy started", description: backup.name });
        return load();
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not copy backup"));
  }

  function saveFile(backup: Backup) {
    void downloadBackup(backup.id, backup.filename).catch((err: unknown) =>
      setError(err instanceof Error ? err.message : "Download failed"),
    );
  }

  function removeBackup(backup: Backup) {
    confirm({
      title: `Delete ${backup.name}?`,
      description: "The snapshot is removed from this Harbor. A destination copy is deleted when no other backup still needs that file.",
      confirmLabel: "Delete",
      onConfirm: () => {
        setError(null);
        void api(`/api/v1/backups/${backup.id}`, { method: "DELETE" })
          .then(() => {
            toast({ title: "Backup deleted", description: backup.name });
            return load();
          })
          .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete backup"));
      },
    });
  }

  const showSkeleton = useSkeletonGate(items === null && !error);

  return (
    <div className="admin-content space-y-6">
      <AdminPageHeader
        title="Backups"
      />
      {dialog}
      {error && !items && <AdminErrorState message={error} onRetry={() => { setError(null); void load(); }} />}
      {error && items && <p className="text-sm text-error-500" role="alert">{error}</p>}

      <form onSubmit={upload} className="admin-card">
        <div className="admin-card-body flex flex-col gap-3 md:flex-row md:items-end">
          <div className="min-w-0 md:w-64">
            <SearchableSelect
              label="Project"
              options={projects.map((project) => ({ id: project.id, label: project.name }))}
              value={uploadProject}
              onChange={setUploadProject}
              placeholder="Select a project"
            />
          </div>
          <label className="block md:w-40">
            <span className={labelClass}>Kind</span>
            <select className={fieldClass} value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="archive">Archive</option>
              <option value="database">Database</option>
              <option value="files">Files</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="block min-w-0 flex-1">
            <span className={labelClass}>File</span>
            <span className={`${fieldClass} relative flex cursor-pointer items-center gap-2 focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-500/20`}>
              <FileUp className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
              <input
                key={fileKey}
                className="absolute inset-0 cursor-pointer opacity-0"
                type="file"
                aria-label="Backup file"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                required
              />
              <span className={`block truncate ${file ? "text-gray-900 dark:text-white" : "text-gray-400"}`}>
                {file ? file.name : "Choose a file"}
              </span>
            </span>
          </label>
          <button className={`${primaryButtonClass} w-full shrink-0 md:w-auto`} disabled={uploading} type="submit">
            <Upload className="h-4 w-4" aria-hidden />
            {uploading ? "Uploading…" : "Upload"}
          </button>
        </div>
      </form>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center" data-layout="backups-filters">
        <label className="relative block min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            className={`${fieldClass} pl-9`}
            placeholder="Search name, source, checksum"
            value={draftQuery}
            onChange={(e) => setDraftQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                const next = new URLSearchParams(params);
                const value = draftQuery.trim();
                if (value) next.set("q", value);
                else next.delete("q");
                next.delete("page");
                setParams(next);
              }
            }}
            aria-label="Search backups"
          />
        </label>
        <div className="min-w-0 lg:w-64 lg:shrink-0">
          <SearchableSelect
            label="Filter by project"
            emptyLabel="All projects"
            options={projects.map((project) => ({ id: project.id, label: project.name }))}
            value={projectId}
            placeholder="All projects"
            onChange={(next) => {
              const paramsNext = new URLSearchParams(params);
              if (next) paramsNext.set("project_id", next);
              else paramsNext.delete("project_id");
              paramsNext.delete("page");
              setParams(paramsNext);
            }}
          />
        </div>
        <select
          className={`${fieldClass} lg:w-40 lg:shrink-0`}
          value={kindFilter}
          onChange={(e) => {
            const next = new URLSearchParams(params);
            if (e.target.value) next.set("kind", e.target.value);
            else next.delete("kind");
            next.delete("page");
            setParams(next);
          }}
          aria-label="Filter by kind"
        >
          <option value="">All kinds</option>
          <option value="archive">Archive</option>
          <option value="database">Database</option>
          <option value="files">Files</option>
          <option value="other">Other</option>
        </select>
      </div>
      {selected.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between dark:border-gray-800 dark:bg-gray-900">
          <p>{selected.length} selected</p>
          <button
            type="button"
            className={dangerButtonClass}
            onClick={() => {
              const ids = selected;
              confirm({
                title: `Delete ${ids.length} backup${ids.length === 1 ? "" : "s"}?`,
                description: "This removes the snapshots from Harbor. Remote copies are deleted when nothing else needs them.",
                confirmLabel: "Delete",
                onConfirm: () => {
                  setError(null);
                  void Promise.all(ids.map((id) => api(`/api/v1/backups/${id}`, { method: "DELETE" })))
                    .then(() => {
                      setSelected([]);
                      toast({ title: "Backups deleted", description: `${ids.length} removed` });
                      return load();
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete backups"));
                },
              });
            }}
          >
            Delete selected
          </button>
        </div>
      )}

      {showSkeleton ? (
        <BackupsTableSkeleton />
      ) : !items ? null : items.length === 0 ? (
        <div className="admin-card">
          <AdminEmptyState icon={Archive} title="No backups match" description="Upload a file above, or push one with a project API key." />
        </div>
      ) : (
        <div className="admin-card min-w-0 overflow-hidden">
          <ul className="divide-y divide-gray-100 md:hidden dark:divide-gray-800">
            {items.map((backup, index) => (
              <li key={backup.id} className="space-y-3 px-4 py-4" data-layout={index === 0 ? "backup-card" : undefined}>
                <div className="flex items-start gap-3">
                  <input
                    type="checkbox"
                    className="mt-1 h-5 w-5 accent-brand-500"
                    checked={selected.includes(backup.id)}
                    aria-label={`Select ${backup.name}`}
                    onChange={(e) => {
                      setSelected((current) => e.target.checked ? [...current, backup.id] : current.filter((id) => id !== backup.id));
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-gray-900 dark:text-white">{backup.name}</p>
                    <p className="admin-break flex items-center gap-1 text-xs text-gray-500">
                      <span>{backup.checksum_sha256.slice(0, 12)}…</span>
                      <CopyButton value={backup.checksum_sha256} label="checksum" />
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium capitalize text-gray-700 dark:bg-white/10 dark:text-gray-200">
                    {backup.kind}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                  <div>
                    <dt className="text-xs text-gray-500">Project</dt>
                    <dd className="truncate text-gray-800 dark:text-gray-100">{backup.project_name}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-gray-500">Size</dt>
                    <dd className="text-gray-800 dark:text-gray-100">{formatBytes(backup.size_bytes)}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-gray-500">When</dt>
                    <dd className="text-gray-800 dark:text-gray-100"><RelativeTime value={backup.created_at} /></dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-gray-500">Where</dt>
                    <dd className="space-y-1 text-gray-800 dark:text-gray-100">
                      <span className="flex flex-wrap gap-1">
                        {backup.destination_only && (
                          <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">Destination only</span>
                        )}
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${runClass(backup.run_status)}`}>{backup.run_status}</span>
                      </span>
                      <p className="text-xs text-gray-500">{backup.destination_only ? "No local copy" : "This machine"}</p>
                      <ul className="space-y-1">
                        {backup.copies?.map((copy) => (
                          <li key={copy.destination_id} className="admin-break text-xs">
                            <span className="font-medium">{copy.name}</span>
                            {" · "}{copyLabel(copy.status)}
                            {" · "}{formatBytes(copy.size_bytes)}
                            {copy.remote_path && <span className="mt-0.5 block font-mono text-[11px] text-gray-500">{copy.remote_path}</span>}
                            {copy.error && <span className="mt-0.5 block text-error-500">{copy.error}</span>}
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                </dl>
                <div className="flex flex-col gap-2">
                  {backup.copies?.some((copy) => copy.status !== "synced") && (
                    <button type="button" className={`${quietButtonClass} w-full`} onClick={() => copyAgain(backup)}>Copy again</button>
                  )}
                  <button
                    type="button"
                    className={`${quietButtonClass} w-full disabled:cursor-not-allowed disabled:opacity-60`}
                    disabled={backup.destination_only && backup.run_status === "failed"}
                    onClick={() => saveFile(backup)}
                  >
                    <Download className="h-4 w-4" aria-hidden />
                    Download
                  </button>
                  <button type="button" className={`${dangerButtonClass} w-full`} onClick={() => removeBackup(backup)}>
                    <Trash2 className="h-4 w-4" aria-hidden />
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
          <table className="admin-table w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr>
                <th className="w-10 px-4 py-3">
                  <span className="sr-only">Select</span>
                </th>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Kind</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">When</th>
                <th className="px-4 py-3 font-medium">Where</th>
                <th className="px-4 py-3 font-medium" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {items.map((backup, index) => (
                <tr key={backup.id} data-layout={index === 0 ? "backup-row" : undefined}>
                  <td className="w-10 px-4 py-3">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand-500"
                      checked={selected.includes(backup.id)}
                      aria-label={`Select ${backup.name}`}
                      onChange={(e) => {
                        setSelected((current) => e.target.checked ? [...current, backup.id] : current.filter((id) => id !== backup.id));
                      }}
                    />
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900 dark:text-white">{backup.name}</p>
                    <p className="text-xs text-gray-500">{backup.checksum_sha256.slice(0, 12)}…</p>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {backup.destination_only && (
                        <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-200">Destination only</span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium capitalize ${runClass(backup.run_status)}`}>{backup.run_status}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">{backup.project_name}</td>
                  <td className="px-4 py-3">
                    <span className="inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium capitalize text-gray-700 dark:bg-white/10 dark:text-gray-200">
                      {backup.kind}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{formatBytes(backup.size_bytes)}</td>
                  <td className="whitespace-nowrap px-4 py-3"><RelativeTime value={backup.created_at} /></td>
                  <td className="px-4 py-3">
                    {backup.destination_only ? (
                      <p className="text-xs text-gray-500">No local copy</p>
                    ) : (
                      <p className="text-xs text-gray-500">This machine</p>
                    )}
                    <ul className="mt-1 space-y-1">
                      {backup.copies?.map((copy) => (
                        <li key={copy.destination_id} className="text-xs text-gray-700 dark:text-gray-200">
                          <span className="font-medium">{copy.name}</span>
                          {" · "}{copyLabel(copy.status)}
                          {" · "}{formatBytes(copy.size_bytes)}
                          {copy.remote_path && <span className="mt-0.5 block break-all font-mono text-[11px] text-gray-500">{copy.remote_path}</span>}
                          {copy.error && <span className="mt-0.5 block text-error-500">{copy.error}</span>}
                        </li>
                      ))}
                    </ul>
                    {backup.copies?.some((copy) => copy.status !== "synced") && (
                      <button type="button" className={quietButtonClass} onClick={() => copyAgain(backup)}>
                        Copy again
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <button
                        type="button"
                        className={`${quietButtonClass} disabled:cursor-not-allowed disabled:opacity-60`}
                        title={backup.destination_only ? "Download from a destination" : "Download"}
                        disabled={backup.destination_only && backup.run_status === "failed"}
                        onClick={() => saveFile(backup)}
                      >
                        <Download className="h-4 w-4" aria-hidden />
                        Download
                      </button>
                      <button type="button" className={dangerButtonClass} onClick={() => removeBackup(backup)}>
                        <Trash2 className="h-4 w-4" aria-hidden />
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <AdminPagination
            page={page}
            pageCount={Math.max(1, Math.ceil(total / pageSize))}
            total={total}
            pageSize={pageSize}
            onPageChange={(nextPage) => {
              const next = new URLSearchParams(params);
              if (nextPage <= 1) next.delete("page");
              else next.set("page", String(nextPage));
              setParams(next);
            }}
          />
        </div>
      )}
    </div>
  );
}
