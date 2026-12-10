import { useAdminAuth } from "@/components/admin/auth/admin-auth-provider";
import { adminConfig } from "@/config/admin.config";
import { CalendarDays, FolderKanban, Settings } from "lucide-react";
import { Link } from "react-router-dom";

function getGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatToday() {
  return new Date().toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function DashboardWelcome() {
  const { admin } = useAdminAuth();
  const name = admin?.username ?? adminConfig.brand.name;

  return (
    <div className="relative overflow-hidden rounded-lg border border-brand-200/60 bg-gradient-to-br from-brand-500 via-brand-600 to-brand-800 p-3 sm:p-4 dark:border-brand-500/20">
      <div
        className="pointer-events-none absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10 blur-2xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-brand-300/20 blur-2xl"
        aria-hidden
      />

      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-medium text-brand-100">
            {getGreeting()}, {name}
          </p>
          <h1 className="mt-0.5 text-lg font-semibold tracking-tight text-white sm:text-xl">
            Dashboard overview
          </h1>
          <p className="mt-2 flex items-center gap-2 text-sm text-brand-100/90">
            <CalendarDays className="h-4 w-4 shrink-0" />
            {formatToday()}
          </p>
        </div>

        <div className="flex w-full flex-col gap-2 min-[420px]:flex-row sm:w-auto">
          <Link
            to="/projects"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-brand-600 shadow-sm transition hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          >
            <FolderKanban className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
            <span className="text-brand-600">Manage projects</span>
          </Link>
          <Link
            to="/settings"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-white/30 bg-white/15 px-4 text-sm font-semibold text-white transition hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30"
          >
            <Settings className="h-4 w-4" />
            Settings
          </Link>
        </div>
      </div>
    </div>
  );
}
