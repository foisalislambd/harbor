import { BrandMark } from "@/components/brand-mark";
import { AdminCommandPalette } from "@/components/admin/layout/admin-command-palette";
import { AdminUserMenu } from "@/components/admin/layout/admin-user-menu";
import { AdminThemeToggle } from "@/components/admin/ui/admin-theme-toggle";
import { adminConfig } from "@/config/admin.config";
import { useAdminSidebar } from "@/context/admin-sidebar-context";
import { Menu, Search, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export function AdminHeader() {
  const { isMobileOpen, isDesktop, toggleMobileSidebar } = useAdminSidebar();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }
      if (!typing && e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setPaletteOpen(true);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="admin-topbar sticky top-0 z-30 w-full bg-white dark:bg-gray-900">
      <div className="flex h-full min-w-0 items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <button
          type="button"
          onClick={toggleMobileSidebar}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-600 transition hover:bg-gray-50 dark:border-gray-800 dark:text-gray-400 dark:hover:bg-white/5 ${isDesktop ? "lg:hidden" : ""}`}
          aria-label={!isDesktop && isMobileOpen ? "Close menu" : "Open menu"}
          aria-expanded={!isDesktop ? isMobileOpen : undefined}
        >
          {!isDesktop && isMobileOpen ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        </button>

        <Link to="/" className="flex min-w-0 items-center gap-2 lg:hidden">
          <BrandMark className="h-9 w-9" />
          <span className="hidden truncate text-base font-semibold text-gray-900 min-[400px]:inline dark:text-white">{adminConfig.brand.name}</span>
        </Link>

        <div className="hidden flex-1 lg:block lg:max-w-lg">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-11 w-full min-w-0 items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 pr-2 pl-3 text-sm text-gray-500 transition hover:border-gray-300 hover:bg-white dark:border-gray-800 dark:bg-white/5 dark:text-gray-400 dark:hover:border-gray-700"
            aria-label="Search pages and actions"
            aria-keyshortcuts="Control+K Meta+K"
          >
            <Search className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
            <span className="min-w-0 flex-1 truncate text-left">Search pages and backups…</span>
            <kbd className="rounded-md border border-gray-200 bg-white px-1.5 py-0.5 text-[11px] font-medium text-gray-500 dark:border-gray-700 dark:bg-gray-900">
              {isMac ? "⌘" : "Ctrl"} K
            </kbd>
          </button>
        </div>

        <div className="ml-auto flex items-center gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gray-200 text-gray-600 lg:hidden dark:border-gray-800 dark:text-gray-400"
            aria-label="Search pages and actions"
          >
            <Search className="h-4 w-4" aria-hidden />
          </button>
          <AdminThemeToggle />
          <AdminUserMenu />
        </div>
      </div>
      <AdminCommandPalette open={paletteOpen} onClose={closePalette} />
    </header>
  );
}
