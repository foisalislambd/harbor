import { AdminGuard } from "@/components/admin/auth/admin-guard";
import { AdminBackdrop } from "@/components/admin/layout/admin-backdrop";
import { AdminHeader } from "@/components/admin/layout/admin-header";
import { AdminSidebar } from "@/components/admin/layout/admin-sidebar";
import {
  SIDEBAR_WIDTH_COLLAPSED,
  SIDEBAR_WIDTH_EXPANDED,
  useAdminSidebar,
} from "@/context/admin-sidebar-context";
import { useDocumentTitle } from "@/hooks/use-document-title";
import { matchAdminNavItem, normalizePathname } from "@/lib/admin-nav";
import { Outlet, useLocation } from "react-router-dom";

export function AdminDashboardLayout() {
  const { pathname } = useLocation();
  const path = normalizePathname(pathname);
  const navItem = matchAdminNavItem(path);
  useDocumentTitle(navItem?.name ?? "Harbor");
  const { isExpanded, isDesktop } = useAdminSidebar();
  const sidebarWidth = isDesktop ? (isExpanded ? SIDEBAR_WIDTH_EXPANDED : SIDEBAR_WIDTH_COLLAPSED) : 0;

  return (
    <AdminGuard>
      <a href="#admin-main" className="admin-skip-link">
        Skip to content
      </a>
      <div className="admin-shell admin-main flex h-dvh w-full overflow-hidden">
        <div className="hidden shrink-0 transition-[width] duration-300 ease-in-out lg:block" style={{ width: sidebarWidth }} aria-hidden />
        <AdminSidebar />
        <AdminBackdrop />
        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <AdminHeader />
          <main id="admin-main" tabIndex={-1} className="admin-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden focus:outline-none">
            <div className="mx-auto w-full max-w-[1440px] px-3 py-4 sm:px-5 sm:py-5 lg:px-6">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </AdminGuard>
  );
}
