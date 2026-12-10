import { AdminSectionTitle } from "@/components/admin/layout/admin-page-header";
import {
  Skeleton,
  SkeletonAvatar,
  SkeletonButton,
  SkeletonCardList,
  SkeletonField,
  SkeletonIcon,
  SkeletonRegion,
  SkeletonTable,
  SkeletonText,
} from "@/components/admin/ui/skeleton";
import { dangerButtonClass, fieldClass, labelClass, primaryButtonClass, quietButtonClass } from "@/lib/fields";
import { Activity, Archive, CalendarClock, Clock, Copy, Download, FolderKanban, HardDrive, KeyRound, Trash2, Webhook } from "lucide-react";

export function DashboardSkeleton() {
  return (
    <SkeletonRegion name="dashboard" className="space-y-5">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" data-layout="stat-grid">
        {[
          { label: "Projects", icon: FolderKanban },
          { label: "Backups", icon: Archive },
          { label: "Stored", icon: HardDrive },
          { label: "Last 24 hours", icon: Clock },
        ].map((card) => {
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
                <Skeleton className="mt-1.5 h-7 w-16" />
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid gap-4 xl:grid-cols-5">
        <section className="admin-card xl:col-span-3" data-layout="recent-backups">
          <div className="admin-card-body">
            <AdminSectionTitle icon={Archive} title="Recent backups" />
            <ul className="divide-y divide-gray-100 dark:divide-gray-800">
              {Array.from({ length: 4 }, (_, index) => (
                <li key={index} className="flex items-start gap-3 py-3">
                  <SkeletonIcon />
                  <span className="min-w-0 flex-1 space-y-1">
                    <SkeletonText className="h-5 w-40" />
                    <SkeletonText className="h-4 w-56" />
                    <SkeletonText className="h-4 w-24" />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section className="admin-card xl:col-span-2">
          <div className="admin-card-body">
            <AdminSectionTitle icon={Activity} title="Activity" />
            <ul className="mt-3 space-y-3">
              {Array.from({ length: 4 }, (_, index) => (
                <li key={index} className="flex items-start gap-2.5">
                  <Skeleton className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full" />
                  <span className="min-w-0 flex-1 space-y-1">
                    <SkeletonText className="h-5 w-36" />
                    <SkeletonText className="h-4 w-28" />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </SkeletonRegion>
  );
}

export function ProjectsSkeleton() {
  return (
    <SkeletonRegion name="projects" className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row" data-layout="projects-toolbar">
        <label className="block min-w-0 flex-1">
          <span className="sr-only">Filter projects</span>
          <input className={`${fieldClass} admin-skeleton`} disabled placeholder="Filter by name" />
        </label>
        <label className="block sm:w-48">
          <span className="sr-only">Sort projects</span>
          <select className={`${fieldClass} admin-skeleton`} disabled defaultValue="name">
            <option value="name">Name</option>
          </select>
        </label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="admin-card" data-layout={index === 0 ? "project-card" : undefined}>
            <div className="flex items-center gap-3 px-4 py-3">
              <SkeletonIcon />
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <SkeletonText className="h-5 w-28" />
                  <Skeleton className="h-5 w-14 shrink-0 rounded-full" />
                </span>
                <SkeletonText className="mt-1 h-4 w-40" />
              </span>
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}

function FieldBar({ label, wide = false }: { label: string; wide?: boolean }) {
  return (
    <label className={wide ? "block md:col-span-2" : "block"}>
      <span className={labelClass}>{label}</span>
      <Skeleton className="skeleton-control admin-field h-9 w-full rounded-lg" />
    </label>
  );
}

export function ProjectDetailSkeleton() {
  return (
    <SkeletonRegion name="project" className="space-y-6">
      <form className="admin-card" data-layout="project-form">
        <div className="admin-card-body grid gap-4 md:grid-cols-2">
          <FieldBar label="Name" />
          <FieldBar label="Status" />
          <FieldBar label="Description" wide />
          <FieldBar label="Keep last N" />
          <FieldBar label="Keep days" />
          <FieldBar label="Quota GB" />
          <div className="md:col-span-2">
            <p className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">Destinations</p>
            <div className="rounded-lg border border-dashed border-gray-300 px-3 py-3 text-sm text-gray-500 dark:border-gray-700">
              No destinations yet. Add one on the Destinations page.
            </div>
            <p className="mt-1.5 text-xs text-gray-500">Each backup is uploaded to every destination you select.</p>
          </div>
          <label className="flex items-start gap-3 md:col-span-2">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-500" disabled />
            <span>
              <span className={labelClass}>Destination only</span>
              <span className="block text-xs text-gray-500">
                Do not keep a local copy. Harbor uploads the archive to the selected destinations, then deletes the temporary file. Download and retention use those destinations.
              </span>
            </span>
          </label>
          <div>
            <button className={`${primaryButtonClass} w-full sm:w-auto`} type="button" disabled>Save project</button>
          </div>
        </div>
      </form>
      <section className="admin-card">
        <div className="admin-card-body space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
              <span className="admin-icon-well">
                <KeyRound className="h-4 w-4" aria-hidden />
              </span>
              API keys
            </h2>
            <button type="button" className={quietButtonClass} disabled>
              <Copy className="h-4 w-4" aria-hidden />
              Copy for AI agent
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input className={`${fieldClass} sm:max-w-xs`} placeholder="Key name" disabled value="production" readOnly />
            <button className={`${primaryButtonClass} w-full shrink-0 sm:w-auto`} type="button" disabled>Create key</button>
          </div>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800" />
        </div>
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="admin-card">
          <div className="admin-card-body space-y-4">
            <AdminSectionTitle icon={CalendarClock} title="Expected schedule" description="Harbor marks a schedule overdue when no backup arrives within the interval." />
            <div className="flex flex-col gap-2">
              <input className={fieldClass} value="nightly" disabled readOnly />
              <input className={fieldClass} value="24" disabled readOnly />
              <button className={quietButtonClass} type="button" disabled>Add schedule</button>
            </div>
            <ul className="space-y-2 text-sm" />
          </div>
        </section>
        <section className="admin-card">
          <div className="admin-card-body space-y-4">
            <AdminSectionTitle icon={Webhook} title="Webhooks" description="Harbor POSTs JSON and signs the body with an X-Harbor-Signature header. The signing secret is shown once." />
            <div className="flex flex-col gap-2">
              <input className={fieldClass} placeholder="https://example.com/hooks/harbor" disabled />
              <button className={quietButtonClass} type="button" disabled>Add webhook</button>
            </div>
            <ul className="space-y-3 text-sm" />
          </div>
        </section>
      </div>
      <section className="admin-card">
        <div className="admin-card-body">
          <AdminSectionTitle
            icon={Archive}
            title="Latest backups"
            actions={<span className="text-sm font-medium text-brand-600 dark:text-brand-300">Open in backups</span>}
          />
          <ul className="mt-3 divide-y divide-gray-100 text-sm dark:divide-gray-800">
            <li className="flex flex-col gap-1 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3" data-layout="project-backup">
              <span className="min-w-0">
                <SkeletonText className="h-5 w-40" />
                <Skeleton className="mt-1 h-5 w-16 rounded-full" />
              </span>
              <SkeletonText className="h-5 w-36" />
            </li>
          </ul>
        </div>
      </section>
    </SkeletonRegion>
  );
}

const backupColumns = ["Select", "Name", "Project", "Kind", "Size", "When", "Where", "Actions"];

export function BackupsTableSkeleton() {
  return (
    <SkeletonRegion name="backups" className="admin-card min-w-0 overflow-hidden">
      <ul className="divide-y divide-gray-100 md:hidden dark:divide-gray-800" data-layout="card-list">
        <li className="space-y-3 px-4 py-4" data-layout="backup-card">
          <div className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5 accent-brand-500" disabled />
            <div className="min-w-0 flex-1">
              <SkeletonText className="h-5 w-40" />
              <p className="admin-break flex items-center gap-1 text-xs text-gray-500">
                <SkeletonText className="h-4 w-24" />
                <button type="button" className="inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-2" disabled>
                  <Copy className="h-4 w-4" aria-hidden />
                </button>
              </p>
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
          </div>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <div>
              <dt className="text-xs text-gray-500">Project</dt>
              <dd><SkeletonText className="h-5 w-20" /></dd>
            </div>
            <div>
              <dt className="text-xs text-gray-500">Size</dt>
              <dd><SkeletonText className="h-5 w-14" /></dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-gray-500">When</dt>
              <dd><SkeletonText className="h-5 w-28" /></dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-gray-500">Where</dt>
              <dd className="space-y-1">
                <Skeleton className="h-5 w-16 rounded-full" />
                <p className="text-xs text-gray-500">This machine</p>
              </dd>
            </div>
          </dl>
          <div className="flex flex-col gap-2">
            <button type="button" className={`${quietButtonClass} w-full`} disabled>
              <Download className="h-4 w-4" aria-hidden />
              Download
            </button>
            <button type="button" className={`${dangerButtonClass} w-full`} disabled>
              <Trash2 className="h-4 w-4" aria-hidden />
              Delete
            </button>
          </div>
        </li>
      </ul>
      <div className="hidden overflow-x-auto md:block" data-layout="table">
        <table className="admin-table w-full min-w-[720px] text-left text-sm">
          <thead>
            <tr>
              {backupColumns.map((column) => (
                <th key={column} className={column === "Select" ? "w-10 px-4 py-3" : "px-4 py-3 font-medium"}>
                  {column === "Select" || column === "Actions" ? <span className="sr-only">{column}</span> : column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            <tr data-layout="backup-row">
              <td className="w-10 px-4 py-3"><Skeleton className="h-4 w-4 rounded" /></td>
              <td className="px-4 py-3">
                <SkeletonText className="h-5 w-36" />
                <SkeletonText className="h-4 w-24" />
                <Skeleton className="mt-1 h-5 w-16 rounded-full" />
              </td>
              <td className="px-4 py-3"><SkeletonText className="h-5 w-20" /></td>
              <td className="px-4 py-3"><Skeleton className="h-5 w-16 rounded-full" /></td>
              <td className="whitespace-nowrap px-4 py-3"><SkeletonText className="h-5 w-14" /></td>
              <td className="whitespace-nowrap px-4 py-3"><SkeletonText className="h-5 w-24" /></td>
              <td className="px-4 py-3"><SkeletonText className="h-4 w-24" /></td>
              <td className="px-4 py-3">
                <span className="flex justify-end gap-1">
                  <Skeleton className="skeleton-control h-9 w-[6.5rem] rounded-lg" />
                  <Skeleton className="skeleton-control h-9 w-[4.5rem] rounded-lg" />
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </SkeletonRegion>
  );
}

export function DestinationsSkeleton() {
  return (
    <SkeletonRegion name="destinations">
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 3 }, (_, index) => (
          <article key={index} className="admin-card" data-layout={index === 0 ? "destination-card" : undefined}>
            <div className="admin-card-body space-y-4">
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-center gap-3">
                  <SkeletonAvatar />
                  <span className="min-w-0">
                    <SkeletonText className="h-6 w-32" />
                    <SkeletonText className="mt-1 h-5 w-40" />
                  </span>
                </span>
                <Skeleton className="h-6 w-16 rounded-full" />
              </div>
              <SkeletonText className="h-5 w-48" />
              <span className="flex flex-wrap gap-2">
                <SkeletonButton />
                <SkeletonButton />
                <SkeletonButton className="w-20" />
              </span>
            </div>
          </article>
        ))}
      </div>
    </SkeletonRegion>
  );
}

export function DestinationCatalogSkeleton() {
  return (
    <SkeletonRegion name="destination-new" className="space-y-6">
      <Skeleton className="skeleton-control admin-field h-9 w-full max-w-md rounded-lg" />
      <section className="space-y-2" data-layout="provider-grid">
        <SkeletonText className="h-5 w-24" />
        <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <span key={index} className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-3 dark:border-gray-700 dark:bg-gray-900">
              <Skeleton className="h-10 w-10 rounded-lg" />
              <SkeletonText className="h-5 w-24" />
            </span>
          ))}
        </div>
      </section>
    </SkeletonRegion>
  );
}

export function DestinationFormSkeleton() {
  return (
    <SkeletonRegion name="destination-form">
      <section className="admin-card" data-layout="destination-form">
        <div className="admin-card-body space-y-4">
          <span className="flex items-center gap-3">
            <SkeletonAvatar />
            <SkeletonText className="h-5 w-64" />
          </span>
          <div className="grid gap-4 md:grid-cols-2">
            <SkeletonField className="md:col-span-2" />
            <SkeletonField />
            <SkeletonField />
            <SkeletonField />
            <SkeletonField />
          </div>
          <SkeletonButton />
        </div>
      </section>
    </SkeletonRegion>
  );
}

export function SettingsSkeleton() {
  return (
    <SkeletonRegion name="settings">
      <section className="admin-card" data-layout="settings-instance">
        <div className="admin-card-body space-y-4">
          <SkeletonText className="h-6 w-28" />
          <SkeletonField labelWidth="w-16" />
          <span className="flex items-start gap-3">
            <Skeleton className="mt-1 h-5 w-5 rounded" />
            <span className="min-w-0 flex-1 space-y-1">
              <SkeletonText className="h-5 w-56" />
              <SkeletonText className="h-4 w-full max-w-lg" />
            </span>
          </span>
          <SkeletonText className="h-5 w-80" />
          <SkeletonButton className="w-20" />
        </div>
      </section>
    </SkeletonRegion>
  );
}

export function SettingsTeamSkeleton() {
  return (
    <SkeletonRegion name="settings-team">
      <span className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
        <span className="min-w-0 space-y-1">
          <SkeletonText className="h-5 w-32" />
          <SkeletonText className="h-5 w-56" />
        </span>
      </span>
    </SkeletonRegion>
  );
}

export function ActivitySkeleton() {
  return (
    <SkeletonRegion name="activity" className="admin-card min-w-0 overflow-hidden" >
      <SkeletonCardList />
      <SkeletonTable columns={["When", "Action", "Actor", "Detail"]} />
    </SkeletonRegion>
  );
}

export function CommandResultsSkeleton() {
  return (
    <SkeletonRegion name="command-results">
      <ul className="space-y-1 p-2" aria-hidden>
        <SkeletonText className="mx-3 mt-2 h-3 w-16" />
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5">
            <SkeletonIcon className="h-4 w-4 rounded" />
            <SkeletonText className="h-5 w-40" />
          </li>
        ))}
      </ul>
    </SkeletonRegion>
  );
}

export function TelegramQrSkeleton() {
  return (
    <SkeletonRegion name="telegram-qr" className="flex flex-col items-center gap-2">
      <Skeleton className="h-64 w-64 max-w-full rounded-lg" />
      <SkeletonText className="h-5 w-28" />
    </SkeletonRegion>
  );
}
