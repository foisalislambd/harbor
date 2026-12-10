import { AdminPageHeader } from "@/components/admin/layout/admin-page-header";
import { AdminAddButton } from "@/components/admin/ui/admin-add-button";
import { AdminEmptyState } from "@/components/admin/ui/admin-empty-state";
import { ProjectsSkeleton } from "@/components/admin/ui/page-skeletons";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { fieldClass, labelClass, primaryButtonClass, quietButtonClass } from "@/lib/fields";
import { useAdminToast } from "@/components/admin/ui/admin-toast-provider";
import { SearchableMultiSelect } from "@/components/admin/ui/searchable-select";
import { ProviderLogo } from "@/components/provider-logo";
import { onLayerEscape, useBackdropDismiss } from "@/lib/backdrop";
import { api, formatBytes, type Destination, type DestinationList, type Project, type Settings } from "@/lib/harbor-api";
import { CARD_PAGE_SIZE, slicePage } from "@/lib/page-slice";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { FolderKanban, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";

function projectWhere(project: Project) {
  const names = (project.destinations ?? []).map((item) => item.name).join(", ");
  if (project.destination_only) return names ? `Destination only · ${names}` : "Destination only";
  return names ? `This machine + ${names}` : "This machine";
}

const emptyForm = {
  name: "",
  description: "",
  retention_count: 14,
  retention_days: 30,
  quota_gb: 0,
};

export default function ProjectsPage() {
  const { toast } = useAdminToast();
  const [params, setParams] = useSearchParams();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [open, setOpen] = useState(params.get("new") === "1");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"name" | "backups" | "storage">("name");
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [page, setPage] = useState(1);
  const [destinationOnly, setDestinationOnly] = useState(false);
  const [destinationIDs, setDestinationIDs] = useState<string[]>([]);
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const createPanelRef = useRef<HTMLFormElement>(null);
  const backdrop = useBackdropDismiss(() => setOpen(false));

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      onLayerEscape(event, createPanelRef.current, () => setOpen(false));
    }
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);

  async function openCreate() {
    setError(null);
    try {
      const [settings, destinationRes] = await Promise.all([
        api<Settings>("/api/v1/settings"),
        api<DestinationList>("/api/v1/destinations"),
      ]);
      setDestinationOnly(settings.destination_only_default);
      setDestinationIDs([]);
      setDestinations(destinationRes.items);
      setOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the form");
    }
  }

  async function load() {
    const res = await api<{ items: Project[] }>("/api/v1/projects");
    setProjects(res.items);
  }

  useEffect(() => {
    let cancelled = false;
    api<{ items: Project[] }>("/api/v1/projects")
      .then((res) => {
        if (!cancelled) setProjects(res.items);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load projects");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          retention_count: Number(form.retention_count),
          retention_days: Number(form.retention_days),
          quota_bytes: Math.round(Number(form.quota_gb) * 1024 * 1024 * 1024),
          destination_only: destinationOnly,
          destination_ids: destinationIDs,
        }),
      });
      setOpen(false);
      setForm(emptyForm);
      setDestinationIDs([]);
      setPage(1);
      if (params.get("new")) setParams({}, { replace: true });
      toast({ title: "Project created", description: form.name });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project");
    } finally {
      setSaving(false);
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (projects ?? []).filter((project) => {
      if (!q) return true;
      return project.name.toLowerCase().includes(q) || project.description.toLowerCase().includes(q) || project.slug.toLowerCase().includes(q);
    });
    rows.sort((a, b) => {
      if (sort === "backups") return b.backup_count - a.backup_count || a.name.localeCompare(b.name);
      if (sort === "storage") return b.used_bytes - a.used_bytes || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
    return rows;
  }, [projects, query, sort]);

  const showSkeleton = useSkeletonGate(!projects && !error);
  const paged = slicePage(visible, page, CARD_PAGE_SIZE);

  return (
    <div className="admin-content space-y-6">
      <AdminPageHeader
        title="Projects"
        actions={<AdminAddButton label="New project" onClick={() => void openCreate()} />}
      />
      {error && <p className="text-sm text-error-500" role="alert">{error}</p>}
      {showSkeleton ? <ProjectsSkeleton /> : projects && projects.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row" data-layout="projects-toolbar">
          <label className="block min-w-0 flex-1">
            <span className="sr-only">Filter projects</span>
            <input className={fieldClass} value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} placeholder="Filter by name" />
          </label>
          <label className="block sm:w-48">
            <span className="sr-only">Sort projects</span>
            <select className={fieldClass} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="name">Name</option>
              <option value="backups">Most backups</option>
              <option value="storage">Most storage</option>
            </select>
          </label>
        </div>
      )}
      {!projects || showSkeleton ? null : projects.length === 0 ? (
        <div className="admin-card">
          <AdminEmptyState
            icon={FolderKanban}
            title="No projects yet"
            action={<AdminAddButton label="New project" onClick={() => void openCreate()} />}
          />
        </div>
      ) : (
        <div className="space-y-4">
        {visible.length === 0 && <p className="text-sm text-gray-500">No projects match that filter.</p>}
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {paged.rows.map((project, index) => (
            <Link key={project.id} to={`/projects/${project.id}`} className="admin-card transition hover:border-brand-300 hover:shadow-sm" data-layout={index === 0 ? "project-card" : undefined}>
              <div className="flex items-center gap-3 px-4 py-3">
                <span className="admin-icon-well">
                  <FolderKanban className="h-4 w-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate text-sm font-semibold text-gray-900 dark:text-white">{project.name}</h2>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium capitalize ${
                        project.status === "active"
                          ? "bg-success-50 text-success-600 dark:bg-success-500/15 dark:text-success-500"
                          : "bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300"
                      }`}
                    >
                      {project.status}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-gray-500">
                    {project.backup_count} backups · {formatBytes(project.used_bytes)} · {projectWhere(project)}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
        {paged.pageCount > 1 && (
          <div className="admin-card">
            <AdminPagination
              page={paged.page}
              pageCount={paged.pageCount}
              total={visible.length}
              pageSize={CARD_PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        )}
        </div>
      )}

      {open && createPortal(
        <div className="admin-portal fixed inset-0 z-[60] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div className="admin-overlay absolute inset-0 bg-gray-950/50" data-backdrop="" onMouseDown={backdrop.onMouseDown} onClick={backdrop.onClick} aria-hidden />
          <form
            ref={createPanelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-project-title"
            onSubmit={createProject}
            className="admin-dialog relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-2xl border border-gray-200 bg-white shadow-xl sm:rounded-xl dark:border-[#3a4860] dark:bg-[#243044]"
          >
            <div className="flex items-center justify-between border-b border-gray-200 px-4 py-4 sm:px-5 dark:border-[#3a4860]">
              <h2 id="new-project-title" className="text-base font-semibold text-gray-900 dark:text-white">New project</h2>
              <button type="button" onClick={() => setOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-white/10" aria-label="Close">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 px-5 py-5">
              <label className="block">
                <span className={labelClass}>Name</span>
                <input className={fieldClass} required placeholder="Photos" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label className="block">
                <span className={labelClass}>Description</span>
                <input className={fieldClass} placeholder="Optional" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block">
                  <span className={labelClass}>Keep last</span>
                  <input className={fieldClass} type="number" min={0} value={form.retention_count} onChange={(e) => setForm({ ...form, retention_count: Number(e.target.value) })} />
                </label>
                <label className="block">
                  <span className={labelClass}>Days</span>
                  <input className={fieldClass} type="number" min={0} value={form.retention_days} onChange={(e) => setForm({ ...form, retention_days: Number(e.target.value) })} />
                </label>
                <label className="block">
                  <span className={labelClass}>Quota GB</span>
                  <input className={fieldClass} type="number" min={0} value={form.quota_gb} onChange={(e) => setForm({ ...form, quota_gb: Number(e.target.value) })} />
                </label>
              </div>
              <label className="flex items-start gap-3">
                <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-500" checked={destinationOnly} onChange={(e) => setDestinationOnly(e.target.checked)} />
                <span>
                  <span className={labelClass}>Destination only</span>
                  <span className="block text-xs text-gray-500">Do not keep a local copy. At least one destination is required.</span>
                </span>
              </label>
              <SearchableMultiSelect
                label="Destinations"
                options={destinations.map((destination) => ({
                  id: destination.id,
                  label: destination.name,
                  keywords: destination.provider_name || destination.provider,
                  icon: <ProviderLogo id={destination.provider} />,
                }))}
                value={destinationIDs}
                onChange={setDestinationIDs}
                placeholder="Search by name or provider"
                hint="Each backup is uploaded to every destination you select."
                empty={<>No destinations yet. Add one on the <Link to="/destinations" className="font-medium text-brand-600 dark:text-brand-300">Destinations</Link> page.</>}
              />
              {destinationOnly && destinationIDs.length === 0 && (
                <p className="text-sm text-error-500">Select at least one destination.</p>
              )}
            </div>
            <div className="flex flex-col-reverse gap-2 border-t border-gray-200 px-4 py-4 sm:flex-row sm:justify-end sm:px-5 dark:border-[#3a4860] [&>button]:w-full sm:[&>button]:w-auto">
              <button type="button" className={quietButtonClass} onClick={() => setOpen(false)}>Cancel</button>
              <button type="submit" className={primaryButtonClass} disabled={saving || (destinationOnly && destinationIDs.length === 0)}>{saving ? "Saving…" : "Create"}</button>
            </div>
          </form>
        </div>,
        document.body,
      )}
    </div>
  );
}
