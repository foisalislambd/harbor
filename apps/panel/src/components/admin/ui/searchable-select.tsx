import { cn } from "@/lib/cn";
import { filterSearchOptions, type SearchOption as SearchOptionBase } from "@/lib/search-options";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";

function useCloseWhenClickOutside(open: boolean, rootRef: RefObject<HTMLElement | null>, setOpen: (next: boolean) => void) {
  useEffect(() => {
    if (!open) return;
    function onClick(event: MouseEvent) {
      const root = rootRef.current;
      const inside = Boolean(root && event.target instanceof Node && root.contains(event.target));
      // Close after this click finishes so the control under the pointer still receives it.
      // Closing on mousedown collapses the in-flow list and the click misses.
      queueMicrotask(() => {
        if (!root?.isConnected || inside) return;
        setOpen(false);
      });
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open, rootRef, setOpen]);
}

export type SearchOption = SearchOptionBase & { icon?: ReactNode };

type MultiProps = {
  label: string;
  options: SearchOption[];
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  hint?: string;
  empty?: ReactNode;
};

export function SearchableMultiSelect({
  label,
  options,
  value,
  onChange,
  placeholder = "Search and select",
  hint,
  empty,
}: MultiProps) {
  const labelId = useId();
  const listId = useId();
  const hintId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(() => new Set(value), [value]);
  const filtered = useMemo(() => filterSearchOptions(options, query), [options, query]);
  const activeIndex = Math.min(active, Math.max(0, filtered.length - 1));
  const byId = useMemo(() => new Map(options.map((option) => [option.id, option])), [options]);

  useCloseWhenClickOutside(open, rootRef, setOpen);

  function toggle(id: string) {
    onChange(selected.has(id) ? value.filter((item) => item !== id) : [...value, id]);
  }

  function selectFiltered() {
    const next = new Set(value);
    for (const option of filtered) next.add(option.id);
    onChange([...next]);
  }

  function clearFiltered() {
    const hide = new Set(filtered.map((option) => option.id));
    onChange(value.filter((id) => !hide.has(id)));
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(filtered.length - 1, (open ? index : -1) + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" && open && filtered[activeIndex]) {
      event.preventDefault();
      toggle(filtered[activeIndex].id);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Home" && open) {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End" && open) {
      event.preventDefault();
      setActive(Math.max(0, filtered.length - 1));
    }
  }

  return (
    <div ref={rootRef} className="min-w-0">
      <label id={labelId} className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300" htmlFor={`${listId}-input`}>
        {label}
      </label>
      {value.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label={`Selected ${label}`}>
          {value.map((id) => {
            const option = byId.get(id);
            if (!option) return null;
            return (
              <li key={id}>
                <span className="inline-flex max-w-full items-center gap-1 rounded-full bg-brand-50 py-1 pr-1 pl-2 text-sm text-brand-800 dark:bg-brand-500/15 dark:text-brand-100">
                  {option.icon}
                  <span className="truncate">{option.label}</span>
                  <button
                    type="button"
                    className="-my-1 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-brand-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 dark:hover:bg-white/10"
                    aria-label={`Remove ${option.label}`}
                    onClick={() => toggle(id)}
                  >
                    <X className="h-3.5 w-3.5" aria-hidden />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {options.length === 0 ? (
        <div className="rounded-lg border border-dashed border-gray-300 px-3 py-3 text-sm text-gray-500 dark:border-gray-700">{empty}</div>
      ) : (
        <>
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            id={`${listId}-input`}
            ref={inputRef}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-labelledby={labelId}
            aria-describedby={hint ? hintId : undefined}
            aria-activedescendant={open && filtered[activeIndex] ? `${listId}-${filtered[activeIndex].id}` : undefined}
            className="admin-field h-11 w-full rounded-lg border border-gray-200 bg-white pr-10 pl-9 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-transparent dark:text-white"
            placeholder={placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              setActive(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKeyDown}
          />
          <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        </div>
          {open && (
            <div data-nested-layer="" className="mt-1 overflow-hidden rounded-lg border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
              <div className="flex gap-2 border-b border-gray-100 px-2 py-1.5 dark:border-gray-800">
                <button type="button" className="h-11 flex-1 rounded-lg text-sm font-medium text-brand-700 hover:bg-brand-50 dark:text-brand-200 dark:hover:bg-white/10" onClick={selectFiltered}>
                  Select matching
                </button>
                <button type="button" className="h-11 flex-1 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 dark:text-gray-300 dark:hover:bg-white/10" onClick={clearFiltered}>
                  Clear matching
                </button>
              </div>
              {filtered.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-gray-500" role="status">No results</p>
              ) : (
                <ul id={listId} role="listbox" aria-multiselectable="true" aria-labelledby={labelId} className="admin-scrollbar max-h-60 overflow-y-auto p-1">
                  {filtered.map((option, index) => {
                    const chosen = selected.has(option.id);
                    return (
                      <li key={option.id} role="presentation">
                        <div
                          id={`${listId}-${option.id}`}
                          role="option"
                          aria-selected={chosen}
                          className={cn(
                            "flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm",
                            index === activeIndex ? "bg-brand-50 dark:bg-white/10" : "",
                          )}
                          onMouseEnter={() => setActive(index)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => toggle(option.id)}
                        >
                          <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded border", chosen ? "border-brand-500 bg-brand-500 text-white" : "border-gray-300 dark:border-gray-600")}>
                            {chosen && <Check className="h-3.5 w-3.5" aria-hidden />}
                          </span>
                          {option.icon}
                          <span className="min-w-0 flex-1 truncate text-gray-900 dark:text-white">{option.label}</span>
                          {option.keywords && <span className="truncate text-xs text-gray-500">{option.keywords}</span>}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      {hint && <p id={hintId} className="mt-1.5 text-xs text-gray-500">{hint}</p>}
    </div>
  );
}

type SingleProps = {
  label: string;
  options: SearchOption[];
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  emptyLabel?: string;
};

export function SearchableSelect({ label, options, value, onChange, placeholder = "Search", emptyLabel }: SingleProps) {
  const labelId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const choices = useMemo(
    () => (emptyLabel ? [{ id: "", label: emptyLabel }, ...options] : options),
    [emptyLabel, options],
  );
  const filtered = useMemo(() => filterSearchOptions(choices, query), [choices, query]);
  const activeIndex = Math.min(active, Math.max(0, filtered.length - 1));
  const current = choices.find((option) => option.id === value);

  useCloseWhenClickOutside(open, rootRef, setOpen);

  function choose(id: string) {
    onChange(id);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.min(filtered.length - 1, (open ? index : -1) + 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActive((index) => Math.max(0, index - 1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      if (filtered[activeIndex]) choose(filtered[activeIndex].id);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div ref={rootRef} className="min-w-0">
      <label id={labelId} className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
        <input
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-labelledby={labelId}
          aria-activedescendant={open && filtered[activeIndex] ? `${listId}-${filtered[activeIndex].id || "empty"}` : undefined}
          className="admin-field h-11 w-full rounded-lg border border-gray-200 bg-white pr-3 pl-9 text-sm text-gray-900 outline-none placeholder:text-gray-400 focus:border-brand-400 focus:ring-2 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-transparent dark:text-white"
          placeholder={open ? placeholder : current?.label || placeholder}
          value={open ? query : current?.label || ""}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      {open && (
        <ul id={listId} role="listbox" aria-labelledby={labelId} data-nested-layer="" className="admin-scrollbar mt-1 max-h-60 overflow-y-auto rounded-lg border border-gray-200 bg-white p-1 shadow-lg dark:border-gray-700 dark:bg-gray-900">
          {filtered.length === 0 ? (
            <li className="px-3 py-6 text-center text-sm text-gray-500" role="status">No results</li>
          ) : filtered.map((option, index) => (
            <li
              key={option.id || "empty"}
              id={`${listId}-${option.id || "empty"}`}
              role="option"
              aria-selected={option.id === value}
              className={cn(
                "flex min-h-11 cursor-pointer items-center rounded-lg px-3 text-sm text-gray-900 dark:text-white",
                index === activeIndex ? "bg-brand-50 dark:bg-white/10" : "",
              )}
              onMouseEnter={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(option.id)}
            >
              <span className="truncate">{option.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
