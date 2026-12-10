import { AdminDialogShell } from "@/components/admin/ui/admin-dialog";
import { CommandResultsSkeleton } from "@/components/admin/ui/page-skeletons";
import { useSkeletonGate } from "@/lib/skeleton-gate";
import { adminNavItems } from "@/config/admin.config";
import { filterCommands } from "@/lib/command-search";
import { cn } from "@/lib/cn";
import { CornerDownLeft, Moon, Plus, Search, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";

type Command = {
  id: string;
  label: string;
  group: string;
  hint?: string;
  icon: LucideIcon;
  keywords?: string;
  run: () => void;
};

type Props = { open: boolean; onClose: () => void };

export function AdminCommandPalette({ open, onClose }: Props) {
  if (!open) return null;
  return <PaletteBody onClose={onClose} />;
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { resolvedTheme, setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const deferredQuery = useDeferredValue(query);
  const showResultsSkeleton = useSkeletonGate(deferredQuery !== query);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  const commands = useMemo<Command[]>(() => {
    const go = (href: string) => () => {
      onClose();
      navigate(href);
    };
    const q = query.trim();
    const list: Command[] = [
      ...adminNavItems.map((item) => ({
        id: `nav-${item.href}`,
        label: item.name,
        group: "Pages",
        hint: item.section,
        icon: item.icon,
        keywords: item.description,
        run: go(item.href),
      })),
      {
        id: "new-project",
        label: "New project",
        group: "Actions",
        icon: Plus,
        keywords: "add create",
        run: go("/projects?new=1"),
      },
      {
        id: "new-destination",
        label: "New destination",
        group: "Actions",
        icon: Plus,
        keywords: "storage s3 telegram",
        run: go("/destinations/new"),
      },
      {
        id: "upload",
        label: "Upload a backup",
        group: "Actions",
        icon: Plus,
        keywords: "file snapshot",
        run: go("/backups"),
      },
      {
        id: "theme",
        label: resolvedTheme === "dark" ? "Switch to light mode" : "Switch to dark mode",
        group: "Actions",
        icon: Moon,
        keywords: "theme dark light appearance",
        run: () => {
          setTheme(resolvedTheme === "dark" ? "light" : "dark");
          onClose();
        },
      },
    ];
    if (q) {
      list.push({
        id: "search-backups",
        label: `Search backups for “${q}”`,
        group: "Search",
        icon: Search,
        keywords: q,
        run: go(`/backups?q=${encodeURIComponent(q)}`),
      });
    }
    return list;
  }, [navigate, onClose, query, resolvedTheme, setTheme]);

  const results = useMemo(() => filterCommands(commands, query), [commands, query]);
  const activeIndex = Math.min(active, Math.max(0, results.length - 1));

  useEffect(() => {
    document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, listId]);

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => (i + 1) % Math.max(1, results.length));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (i - 1 + results.length) % Math.max(1, results.length));
    } else if (e.key === "Enter") {
      e.preventDefault();
      results[activeIndex]?.run();
    }
  }

  return (
    <AdminDialogShell onClose={onClose} label="Search" initialFocusRef={inputRef} className="max-w-xl">
      <div className="flex items-center gap-3 border-b border-gray-200 px-4 dark:border-gray-800">
        <Search className="h-5 w-5 shrink-0 text-gray-400" aria-hidden />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder="Search pages, projects, and backups…"
          className="h-14 w-full bg-transparent text-base text-gray-900 placeholder:text-gray-400 focus:outline-none dark:text-white"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={results.length ? `${listId}-${activeIndex}` : undefined}
          aria-autocomplete="list"
          aria-label="Search pages and actions"
        />
        <kbd className="hidden rounded-md border border-gray-200 px-1.5 py-0.5 text-[11px] font-medium text-gray-500 sm:block dark:border-gray-700">
          Esc
        </kbd>
      </div>
      <ul id={listId} role="listbox" aria-label="Results" className="admin-scrollbar max-h-[min(60dvh,420px)] overflow-y-auto p-2">
        {showResultsSkeleton ? <CommandResultsSkeleton /> : null}
        {!showResultsSkeleton && results.length === 0 && (
          <li className="px-3 py-10 text-center text-sm text-gray-500">No results for “{query}”</li>
        )}
        {!showResultsSkeleton && results.map((command, index) => {
          const header = results[index - 1]?.group !== command.group ? command.group : null;
          const Icon = command.icon;
          const selected = index === activeIndex;
          return (
            <li key={command.id} role="presentation">
              {header && (
                <p className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-gray-500 uppercase">
                  {header}
                </p>
              )}
              <div
                id={`${listId}-${index}`}
                role="option"
                aria-selected={selected}
                onMouseMove={() => setActive(index)}
                onClick={() => command.run()}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-sm",
                  selected ? "bg-brand-500 text-white" : "text-gray-700 dark:text-gray-300",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                <span className="flex-1 truncate font-medium">{command.label}</span>
                {command.hint && <span className={cn("text-xs", selected ? "text-white/80" : "text-gray-500")}>{command.hint}</span>}
                {selected && <CornerDownLeft className="h-3.5 w-3.5 opacity-70" aria-hidden />}
              </div>
            </li>
          );
        })}
      </ul>
    </AdminDialogShell>
  );
}
